package controller

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

type documentTopicTranslationRequest struct {
	Lang string `json:"lang"`
	Name string `json:"name"`
}

type documentTopicRequest struct {
	Id           int                               `json:"id"`
	ParentId     int                               `json:"parent_id"`
	Sort         int                               `json:"sort"`
	Translations []documentTopicTranslationRequest `json:"translations"`
}

type documentTranslationRequest struct {
	Lang    string `json:"lang"`
	Title   string `json:"title"`
	Content string `json:"content"`
}

type documentRequest struct {
	Id           int                          `json:"id"`
	TopicId      int                          `json:"topic_id"`
	Visibility   int                          `json:"visibility"`
	IsPublished  bool                         `json:"is_published"`
	Sort         int                          `json:"sort"`
	Translations []documentTranslationRequest `json:"translations"`
}

func GetDocumentTopics(c *gin.Context) {
	topics, err := model.GetAllDocumentTopics()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	topicIds := make([]int, 0, len(topics))
	for _, topic := range topics {
		topicIds = append(topicIds, topic.Id)
	}
	translations, err := model.GetDocumentTopicTranslations(topicIds)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	type topicItem struct {
		Id           int                               `json:"id"`
		ParentId     int                               `json:"parent_id"`
		Sort         int                               `json:"sort"`
		Translations []documentTopicTranslationRequest `json:"translations"`
	}
	items := make([]topicItem, 0, len(topics))
	for _, topic := range topics {
		item := topicItem{
			Id:           topic.Id,
			ParentId:     topic.ParentId,
			Sort:         topic.Sort,
			Translations: []documentTopicTranslationRequest{},
		}
		for _, translation := range translations {
			if translation.TopicId == topic.Id {
				item.Translations = append(item.Translations, documentTopicTranslationRequest{Lang: translation.Lang, Name: translation.Name})
			}
		}
		items = append(items, item)
	}
	common.ApiSuccess(c, items)
}

func AddDocumentTopic(c *gin.Context) {
	request := documentTopicRequest{}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiError(c, err)
		return
	}
	if !validateDocumentTopicTranslations(request.Translations) {
		common.ApiErrorT(c, "Topic requires a non-empty name in the base language and unique valid language codes")
		return
	}
	topic := &model.DocumentTopic{ParentId: request.ParentId, Sort: request.Sort}
	if err := topic.Insert(); err != nil {
		common.ApiError(c, err)
		return
	}
	translations := buildDocumentTopicTranslations(request.Translations)
	if err := model.ReplaceDocumentTopicTranslations(topic.Id, translations); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, topic)
}

func UpdateDocumentTopic(c *gin.Context) {
	request := documentTopicRequest{}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiError(c, err)
		return
	}
	topic, err := model.GetDocumentTopicById(request.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !validateDocumentTopicTranslations(request.Translations) {
		common.ApiErrorT(c, "Topic requires a non-empty name in the base language and unique valid language codes")
		return
	}
	topic.ParentId = request.ParentId
	topic.Sort = request.Sort
	if err := topic.Update(); err != nil {
		common.ApiError(c, err)
		return
	}
	translations := buildDocumentTopicTranslations(request.Translations)
	if err := model.ReplaceDocumentTopicTranslations(topic.Id, translations); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, topic)
}

func DeleteDocumentTopic(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.DeleteDocumentTopicById(id); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

func validateDocumentTopicTranslations(translations []documentTopicTranslationRequest) bool {
	baseSeen := false
	seen := make(map[string]bool)
	for _, translation := range translations {
		if !model.IsValidDocumentLanguage(translation.Lang) || seen[translation.Lang] {
			return false
		}
		seen[translation.Lang] = true
		if translation.Lang == model.DocumentBaseLanguage && translation.Name != "" {
			baseSeen = true
		}
	}
	return baseSeen
}

func buildDocumentTopicTranslations(requests []documentTopicTranslationRequest) []model.DocumentTopicTranslation {
	translations := make([]model.DocumentTopicTranslation, 0, len(requests))
	for _, request := range requests {
		if request.Name == "" {
			continue
		}
		translations = append(translations, model.DocumentTopicTranslation{Lang: request.Lang, Name: request.Name})
	}
	return translations
}

func GetDocuments(c *gin.Context) {
	keyword := c.Query("keyword")
	topicId, _ := strconv.Atoi(c.Query("topic_id"))
	pageInfo := common.GetPageQuery(c)
	documents, total, err := model.GetDocuments(keyword, topicId, pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(documents)
	common.ApiSuccess(c, pageInfo)
}

func GetDocumentDetail(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	document, err := model.GetDocumentById(id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, document)
}

func validateDocumentRequest(request *documentRequest) bool {
	if request.TopicId != 0 {
		if _, err := model.GetDocumentTopicById(request.TopicId); err != nil {
			return false
		}
	}
	if request.Visibility != model.DocumentVisibilityPublic &&
		request.Visibility != model.DocumentVisibilityLoginUser &&
		request.Visibility != model.DocumentVisibilityAdminUser {
		return false
	}
	baseSeen := false
	seen := make(map[string]bool)
	for _, translation := range request.Translations {
		if !model.IsValidDocumentLanguage(translation.Lang) || seen[translation.Lang] {
			return false
		}
		seen[translation.Lang] = true
		if translation.Lang == model.DocumentBaseLanguage && translation.Title != "" {
			baseSeen = true
		}
	}
	return baseSeen
}

func buildDocumentTranslations(requests []documentTranslationRequest) []model.DocumentTranslation {
	translations := make([]model.DocumentTranslation, 0, len(requests))
	for _, request := range requests {
		if request.Title == "" && request.Content == "" {
			continue
		}
		translations = append(translations, model.DocumentTranslation{Lang: request.Lang, Title: request.Title, Content: request.Content})
	}
	return translations
}

func AddDocument(c *gin.Context) {
	request := documentRequest{}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiError(c, err)
		return
	}
	if !validateDocumentRequest(&request) {
		common.ApiErrorT(c, "Document requires a valid topic, visibility, and a non-empty title in the base language")
		return
	}
	document := &model.Document{
		TopicId:     request.TopicId,
		Visibility:  request.Visibility,
		IsPublished: request.IsPublished,
		Sort:        request.Sort,
	}
	translations := buildDocumentTranslations(request.Translations)
	if err := document.Insert(translations); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, document)
}

func UpdateDocument(c *gin.Context) {
	request := documentRequest{}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiError(c, err)
		return
	}
	document, err := model.GetDocumentById(request.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !validateDocumentRequest(&request) {
		common.ApiErrorT(c, "Document requires a valid topic, visibility, and a non-empty title in the base language")
		return
	}
	document.TopicId = request.TopicId
	document.Visibility = request.Visibility
	document.IsPublished = request.IsPublished
	document.Sort = request.Sort
	translations := buildDocumentTranslations(request.Translations)
	if err := document.Update(translations); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, document)
}

func DeleteDocument(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.DeleteDocumentById(id); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

// resolveDocumentLanguage picks the display language: the lang query param
// first, then the Accept-Language header, then the base language.
func resolveDocumentLanguage(c *gin.Context) string {
	if lang := c.Query("lang"); model.IsValidDocumentLanguage(lang) {
		return lang
	}
	header := c.GetHeader("Accept-Language")
	for part := range strings.SplitSeq(header, ",") {
		tag := strings.TrimSpace(part)
		if index := strings.IndexByte(tag, ';'); index >= 0 {
			tag = tag[:index]
		}
		tag, _, _ = strings.Cut(tag, "-")
		if tag == "zh" {
			if strings.HasPrefix(strings.ToLower(strings.TrimSpace(part)), "zh-tw") {
				return "zh-TW"
			}
			return "zh"
		}
		if model.IsValidDocumentLanguage(tag) {
			return tag
		}
	}
	return model.DocumentBaseLanguage
}

type documentTopicTreeNode struct {
	Id       int    `json:"id"`
	ParentId int    `json:"parent_id"`
	Sort     int    `json:"sort"`
	Name     string `json:"name"`
}

type documentTreeItem struct {
	Id      int    `json:"id"`
	TopicId int    `json:"topic_id"`
	Sort    int    `json:"sort"`
	Title   string `json:"title"`
}

func GetDocumentTreeForUser(c *gin.Context) {
	lang := resolveDocumentLanguage(c)
	topics, err := model.GetAllDocumentTopics()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	topicIds := make([]int, 0, len(topics))
	for _, topic := range topics {
		topicIds = append(topicIds, topic.Id)
	}
	translations, err := model.GetDocumentTopicTranslations(topicIds)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	nodes := make([]documentTopicTreeNode, 0, len(topics))
	for _, topic := range topics {
		node := documentTopicTreeNode{Id: topic.Id, ParentId: topic.ParentId, Sort: topic.Sort}
		for _, translation := range translations {
			if translation.TopicId == topic.Id && translation.Lang == lang {
				node.Name = translation.Name
				break
			}
		}
		if node.Name == "" {
			for _, translation := range translations {
				if translation.TopicId == topic.Id && translation.Lang == model.DocumentBaseLanguage {
					node.Name = translation.Name
					break
				}
			}
		}
		nodes = append(nodes, node)
	}
	maxVisibility := model.DocumentMinVisibilityForRole(c.GetInt("role"))
	documents, err := model.GetVisibleDocuments(maxVisibility, lang)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	items := make([]documentTreeItem, 0, len(documents))
	for _, document := range documents {
		title := ""
		if len(document.Translations) > 0 {
			title = document.Translations[0].Title
		}
		items = append(items, documentTreeItem{Id: document.Id, TopicId: document.TopicId, Sort: document.Sort, Title: title})
	}
	common.ApiSuccess(c, gin.H{
		"lang":      lang,
		"topics":    nodes,
		"documents": items,
	})
}

type documentDetailResponse struct {
	Id          int    `json:"id"`
	TopicId     int    `json:"topic_id"`
	Title       string `json:"title"`
	Content     string `json:"content"`
	UpdatedTime int64  `json:"updated_time"`
}

func GetDocumentForUser(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	lang := resolveDocumentLanguage(c)
	maxVisibility := model.DocumentMinVisibilityForRole(c.GetInt("role"))
	document, err := model.GetVisibleDocumentById(id, maxVisibility, lang)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Document not found"))
		return
	}
	picked := model.PickDocumentTranslation(document.Translations, lang)
	response := documentDetailResponse{
		Id:          document.Id,
		TopicId:     document.TopicId,
		UpdatedTime: document.UpdatedTime,
	}
	if picked != nil {
		response.Title = picked.Title
		response.Content = picked.Content
	}
	common.ApiSuccess(c, response)
}
