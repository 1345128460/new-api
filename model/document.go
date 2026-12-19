package model

import (
	"errors"
	"slices"

	"github.com/QuantumNous/new-api/common"

	"gorm.io/gorm"
)

// Document visibility levels. A document is visible to viewers whose role
// satisfies the required minimum: anonymous users only see public documents.
const (
	DocumentVisibilityPublic    = 1
	DocumentVisibilityLoginUser = 2
	DocumentVisibilityAdminUser = 3
)

// Documents are authored in English (the project base language); any other
// translation is optional and falls back to English when missing.
const DocumentBaseLanguage = "en"

// DocumentMaxDepth bounds the topic tree depth to keep cycle walks finite.
const DocumentMaxDepth = 10

// DocumentLanguages must stay aligned with web/src/i18n locale codes.
var DocumentLanguages = []string{"en", "zh", "zh-TW", "fr", "ru", "ja", "vi"}

type DocumentTopic struct {
	Id          int            `json:"id"`
	ParentId    int            `json:"parent_id" gorm:"index"`
	Sort        int            `json:"sort"`
	CreatedTime int64          `json:"created_time" gorm:"bigint"`
	UpdatedTime int64          `json:"updated_time" gorm:"bigint"`
	DeletedAt   gorm.DeletedAt `gorm:"index"`
}

type DocumentTopicTranslation struct {
	Id      int    `json:"id"`
	TopicId int    `json:"topic_id" gorm:"uniqueIndex:idx_doc_topic_lang"`
	Lang    string `json:"lang" gorm:"uniqueIndex:idx_doc_topic_lang;size:16"`
	Name    string `json:"name" gorm:"size:255"`
}

type Document struct {
	Id          int            `json:"id"`
	TopicId     int            `json:"topic_id" gorm:"index"`
	Visibility  int            `json:"visibility"`
	IsPublished bool           `json:"is_published"`
	Sort        int            `json:"sort"`
	CreatedTime int64          `json:"created_time" gorm:"bigint"`
	UpdatedTime int64          `json:"updated_time" gorm:"bigint"`
	DeletedAt   gorm.DeletedAt `gorm:"index"`

	Translations []DocumentTranslation `json:"translations" gorm:"-:all"`
}

type DocumentTranslation struct {
	Id         int    `json:"id"`
	DocumentId int    `json:"document_id" gorm:"uniqueIndex:idx_doc_trans_doc_lang"`
	Lang       string `json:"lang" gorm:"uniqueIndex:idx_doc_trans_doc_lang;size:16"`
	Title      string `json:"title" gorm:"size:255"`
	Content    string `json:"content" gorm:"type:text"`
}

func IsValidDocumentLanguage(lang string) bool {
	return slices.Contains(DocumentLanguages, lang)
}

// DocumentMinVisibilityForRole maps a viewer role to the highest visibility
// level it may read: anonymous viewers only see public documents.
func DocumentMinVisibilityForRole(role int) int {
	if role >= common.RoleAdminUser {
		return DocumentVisibilityAdminUser
	}
	if role >= common.RoleCommonUser {
		return DocumentVisibilityLoginUser
	}
	return DocumentVisibilityPublic
}

func GetDocumentTopicById(id int) (*DocumentTopic, error) {
	if id == 0 {
		return nil, errors.New("topic id is empty")
	}
	topic := &DocumentTopic{}
	err := DB.First(topic, "id = ?", id).Error
	return topic, err
}

func GetAllDocumentTopics() ([]*DocumentTopic, error) {
	var topics []*DocumentTopic
	err := DB.Order("sort asc, id asc").Find(&topics).Error
	return topics, err
}

func GetDocumentTopicTranslations(topicIds []int) ([]DocumentTopicTranslation, error) {
	var translations []DocumentTopicTranslation
	if len(topicIds) == 0 {
		return translations, nil
	}
	err := DB.Where("topic_id IN ?", topicIds).Find(&translations).Error
	return translations, err
}

// ValidateDocumentTopicParent rejects parents that do not exist, that are the
// topic itself, or that are one of its descendants (which would form a cycle).
func ValidateDocumentTopicParent(topicId int, parentId int) error {
	if parentId == 0 {
		return nil
	}
	depth := 0
	for currentId := parentId; currentId != 0; depth++ {
		if currentId == topicId {
			return errors.New("topic parent cannot be itself or one of its descendants")
		}
		if depth >= DocumentMaxDepth {
			return errors.New("topic tree is too deep")
		}
		parent, err := GetDocumentTopicById(currentId)
		if err != nil {
			return errors.New("parent topic does not exist")
		}
		currentId = parent.ParentId
	}
	return nil
}

func (topic *DocumentTopic) Insert() error {
	if err := ValidateDocumentTopicParent(0, topic.ParentId); err != nil {
		return err
	}
	now := common.GetTimestamp()
	topic.CreatedTime = now
	topic.UpdatedTime = now
	return DB.Create(topic).Error
}

func (topic *DocumentTopic) Update() error {
	if err := ValidateDocumentTopicParent(topic.Id, topic.ParentId); err != nil {
		return err
	}
	topic.UpdatedTime = common.GetTimestamp()
	return DB.Model(topic).Select("parent_id", "sort", "updated_time").Updates(topic).Error
}

func ReplaceDocumentTopicTranslations(topicId int, translations []DocumentTopicTranslation) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("topic_id = ?", topicId).Delete(&DocumentTopicTranslation{}).Error; err != nil {
			return err
		}
		for i := range translations {
			translations[i].Id = 0
			translations[i].TopicId = topicId
		}
		if len(translations) > 0 {
			return tx.Create(&translations).Error
		}
		return nil
	})
}

func DeleteDocumentTopicById(id int) error {
	var childCount int64
	err := DB.Model(&DocumentTopic{}).Where("parent_id = ?", id).Count(&childCount).Error
	if err != nil {
		return err
	}
	if childCount > 0 {
		return errors.New("topic has child topics, move or delete them first")
	}
	var docCount int64
	err = DB.Model(&Document{}).Where("topic_id = ?", id).Count(&docCount).Error
	if err != nil {
		return err
	}
	if docCount > 0 {
		return errors.New("topic contains documents, move or delete them first")
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("topic_id = ?", id).Delete(&DocumentTopicTranslation{}).Error; err != nil {
			return err
		}
		return tx.Delete(&DocumentTopic{}, "id = ?", id).Error
	})
}

func searchDocumentIdsByTitle(keyword string) *gorm.DB {
	return DB.Model(&DocumentTranslation{}).
		Select("document_id").
		Where("title LIKE ?", "%"+keyword+"%")
}

func GetDocuments(keyword string, topicId int, startIdx int, num int) ([]*Document, int64, error) {
	query := DB.Model(&Document{})
	if topicId > 0 {
		query = query.Where("topic_id = ?", topicId)
	}
	if keyword != "" {
		query = query.Where("id IN (?)", searchDocumentIdsByTitle(keyword))
	}
	var total int64
	err := query.Count(&total).Error
	if err != nil {
		return nil, 0, err
	}
	var documents []*Document
	err = query.Order("id desc").Limit(num).Offset(startIdx).Find(&documents).Error
	if err != nil {
		return nil, 0, err
	}
	documentIds := make([]int, 0, len(documents))
	for _, document := range documents {
		documentIds = append(documentIds, document.Id)
	}
	translations, err := GetDocumentTranslations(documentIds)
	if err != nil {
		return nil, 0, err
	}
	byDocumentId := make(map[int][]DocumentTranslation)
	for _, translation := range translations {
		byDocumentId[translation.DocumentId] = append(byDocumentId[translation.DocumentId], translation)
	}
	for _, document := range documents {
		document.Translations = byDocumentId[document.Id]
		if document.Translations == nil {
			document.Translations = []DocumentTranslation{}
		}
	}
	return documents, total, nil
}

func GetDocumentTranslations(documentIds []int) ([]DocumentTranslation, error) {
	var translations []DocumentTranslation
	if len(documentIds) == 0 {
		return translations, nil
	}
	err := DB.Where("document_id IN ?", documentIds).Find(&translations).Error
	// Keep the JSON contract stable: always serialize as an array, never null.
	if translations == nil {
		translations = []DocumentTranslation{}
	}
	return translations, err
}

func GetDocumentById(id int) (*Document, error) {
	if id == 0 {
		return nil, errors.New("document id is empty")
	}
	document := &Document{}
	err := DB.First(document, "id = ?", id).Error
	if err != nil {
		return nil, err
	}
	translations, err := GetDocumentTranslations([]int{id})
	if err != nil {
		return nil, err
	}
	document.Translations = translations
	return document, nil
}

// PickDocumentTranslation returns the translation for lang, falling back to
// the base language and then to whatever translation exists.
func PickDocumentTranslation(translations []DocumentTranslation, lang string) *DocumentTranslation {
	var fallback *DocumentTranslation
	for i := range translations {
		if translations[i].Lang == lang {
			return &translations[i]
		}
		if translations[i].Lang == DocumentBaseLanguage {
			fallback = &translations[i]
		}
	}
	if fallback != nil {
		return fallback
	}
	if len(translations) > 0 {
		return &translations[0]
	}
	return nil
}

func (document *Document) Insert(translations []DocumentTranslation) error {
	now := common.GetTimestamp()
	document.CreatedTime = now
	document.UpdatedTime = now
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(document).Error; err != nil {
			return err
		}
		for i := range translations {
			translations[i].Id = 0
			translations[i].DocumentId = document.Id
		}
		if len(translations) > 0 {
			return tx.Create(&translations).Error
		}
		return nil
	})
}

func (document *Document) Update(translations []DocumentTranslation) error {
	document.UpdatedTime = common.GetTimestamp()
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(document).Select("topic_id", "visibility", "is_published", "sort", "updated_time").Updates(document).Error; err != nil {
			return err
		}
		if err := tx.Where("document_id = ?", document.Id).Delete(&DocumentTranslation{}).Error; err != nil {
			return err
		}
		for i := range translations {
			translations[i].Id = 0
			translations[i].DocumentId = document.Id
		}
		if len(translations) > 0 {
			return tx.Create(&translations).Error
		}
		return nil
	})
}

func DeleteDocumentById(id int) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("document_id = ?", id).Delete(&DocumentTranslation{}).Error; err != nil {
			return err
		}
		return tx.Delete(&Document{}, "id = ?", id).Error
	})
}

// GetVisibleDocuments lists published documents the given role may read, with
// their titles localized to lang (English fallback).
func GetVisibleDocuments(maxVisibility int, lang string) ([]*Document, error) {
	var documents []*Document
	err := DB.Where("is_published = ? AND visibility <= ?", true, maxVisibility).
		Order("sort asc, id asc").Find(&documents).Error
	if err != nil {
		return nil, err
	}
	documentIds := make([]int, 0, len(documents))
	for _, document := range documents {
		documentIds = append(documentIds, document.Id)
	}
	translations, err := GetDocumentTranslations(documentIds)
	if err != nil {
		return nil, err
	}
	byDocumentId := make(map[int][]DocumentTranslation)
	for _, translation := range translations {
		byDocumentId[translation.DocumentId] = append(byDocumentId[translation.DocumentId], translation)
	}
	for _, document := range documents {
		document.Translations = byDocumentId[document.Id]
		if picked := PickDocumentTranslation(document.Translations, lang); picked != nil {
			document.Translations = []DocumentTranslation{*picked}
		} else {
			document.Translations = []DocumentTranslation{}
		}
	}
	return documents, nil
}

// GetVisibleDocumentById returns one published document the given role may
// read, with content localized to lang (English fallback).
func GetVisibleDocumentById(id int, maxVisibility int, lang string) (*Document, error) {
	document := &Document{}
	err := DB.Where("id = ? AND is_published = ? AND visibility <= ?", id, true, maxVisibility).
		First(document).Error
	if err != nil {
		return nil, err
	}
	translations, err := GetDocumentTranslations([]int{id})
	if err != nil {
		return nil, err
	}
	document.Translations = translations
	return document, nil
}
