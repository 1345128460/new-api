package model

import (
	"os"
	"testing"

	"github.com/QuantumNous/new-api/common"

	"github.com/glebarez/sqlite"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

// useDocumentMatrixDB points DB at fresh document tables on dialect, skipping
// MySQL and PostgreSQL unless TEST_MYSQL_DSN / TEST_POSTGRES_DSN are set.
func useDocumentMatrixDB(t *testing.T, dialect string) {
	t.Helper()
	var dialector gorm.Dialector
	switch dialect {
	case "sqlite":
		dialector = sqlite.Open(":memory:")
	case "mysql":
		dsn := os.Getenv("TEST_MYSQL_DSN")
		if dsn == "" {
			t.Skip("TEST_MYSQL_DSN is not configured")
		}
		dialector = mysql.Open(dsn)
	case "postgres":
		dsn := os.Getenv("TEST_POSTGRES_DSN")
		if dsn == "" {
			t.Skip("TEST_POSTGRES_DSN is not configured")
		}
		dialector = postgres.Open(dsn)
	}
	db, err := gorm.Open(dialector, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: "document_test_"}})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	previousDB := DB
	DB = db
	t.Cleanup(func() {
		DB = previousDB
		require.NoError(t, db.Migrator().DropTable(
			&DocumentTopic{}, &DocumentTopicTranslation{}, &Document{}, &DocumentTranslation{},
		))
		require.NoError(t, sqlDB.Close())
	})
	require.NoError(t, db.AutoMigrate(
		&DocumentTopic{}, &DocumentTopicTranslation{}, &Document{}, &DocumentTranslation{},
	))
	var version string
	versionQuery := "SELECT version()"
	if dialect == "sqlite" {
		versionQuery = "SELECT sqlite_version()"
	}
	require.NoError(t, db.Raw(versionQuery).Scan(&version).Error)
	t.Logf("database version: %s", version)
}

func mustCreateTopic(t *testing.T, parentId int) *DocumentTopic {
	t.Helper()
	topic := &DocumentTopic{ParentId: parentId}
	require.NoError(t, topic.Insert())
	return topic
}

func mustCreateDocument(t *testing.T, topicId int, visibility int, isPublished bool, translations []DocumentTranslation) *Document {
	t.Helper()
	document := &Document{TopicId: topicId, Visibility: visibility, IsPublished: isPublished}
	require.NoError(t, document.Insert(translations))
	return document
}

func TestDocumentTopicParentCycleValidation(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			useDocumentMatrixDB(t, dialect)
			root := mustCreateTopic(t, 0)
			child := mustCreateTopic(t, root.Id)
			grandchild := mustCreateTopic(t, child.Id)

			// Nonexistent parent is rejected.
			assert.Error(t, ValidateDocumentTopicParent(root.Id, 99999))
			// Self parent and descendant parent (cycle) are rejected.
			assert.Error(t, ValidateDocumentTopicParent(root.Id, root.Id))
			assert.Error(t, ValidateDocumentTopicParent(root.Id, grandchild.Id))
			// A valid parent outside the own ancestry passes.
			other := mustCreateTopic(t, 0)
			assert.NoError(t, ValidateDocumentTopicParent(other.Id, child.Id))
			assert.NoError(t, ValidateDocumentTopicParent(grandchild.Id, root.Id))

			// Reparenting into the own subtree is rejected by Update.
			root.ParentId = grandchild.Id
			assert.Error(t, root.Update())
			child.ParentId = child.Id
			assert.Error(t, child.Update())
		})
	}
}

func TestDocumentTopicDeleteGuards(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			useDocumentMatrixDB(t, dialect)
			parent := mustCreateTopic(t, 0)
			child := mustCreateTopic(t, parent.Id)
			leaf := mustCreateTopic(t, 0)

			// A topic with child topics cannot be deleted.
			assert.Error(t, DeleteDocumentTopicById(parent.Id))
			// A topic containing documents cannot be deleted.
			mustCreateDocument(t, child.Id, DocumentVisibilityPublic, true, []DocumentTranslation{
				{Lang: DocumentBaseLanguage, Title: "Hello", Content: "# Hello"},
			})
			assert.Error(t, DeleteDocumentTopicById(child.Id))
			// A leaf topic without documents is deleted with its translations.
			require.NoError(t, ReplaceDocumentTopicTranslations(leaf.Id, []DocumentTopicTranslation{
				{Lang: DocumentBaseLanguage, Name: "Leaf"},
			}))
			assert.NoError(t, DeleteDocumentTopicById(leaf.Id))
			_, err := GetDocumentTopicById(leaf.Id)
			assert.Error(t, err)
			translations, err := GetDocumentTopicTranslations([]int{leaf.Id})
			require.NoError(t, err)
			assert.Empty(t, translations)
		})
	}
}

func TestDocumentVisibilityAndLanguageFallback(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			useDocumentMatrixDB(t, dialect)
			topic := mustCreateTopic(t, 0)
			publicDoc := mustCreateDocument(t, topic.Id, DocumentVisibilityPublic, true, []DocumentTranslation{
				{Lang: DocumentBaseLanguage, Title: "Public EN", Content: "public"},
			})
			loginDoc := mustCreateDocument(t, topic.Id, DocumentVisibilityLoginUser, true, []DocumentTranslation{
				{Lang: DocumentBaseLanguage, Title: "Login EN", Content: "login"},
			})
			adminDoc := mustCreateDocument(t, topic.Id, DocumentVisibilityAdminUser, true, []DocumentTranslation{
				{Lang: DocumentBaseLanguage, Title: "Admin EN", Content: "admin"},
			})
			draft := mustCreateDocument(t, topic.Id, DocumentVisibilityPublic, false, []DocumentTranslation{
				{Lang: DocumentBaseLanguage, Title: "Draft", Content: "draft"},
			})
			fallbackDoc := mustCreateDocument(t, topic.Id, DocumentVisibilityPublic, true, []DocumentTranslation{
				{Lang: DocumentBaseLanguage, Title: "Only EN", Content: "english only"},
				{Lang: "zh", Title: "中文标题", Content: "中文内容"},
			})

			cases := []struct {
				role    int
				doc     *Document
				visible bool
			}{
				{role: 0, doc: publicDoc, visible: true},
				{role: 0, doc: loginDoc, visible: false},
				{role: 0, doc: adminDoc, visible: false},
				{role: 0, doc: draft, visible: false},
				{role: common.RoleCommonUser, doc: publicDoc, visible: true},
				{role: common.RoleCommonUser, doc: loginDoc, visible: true},
				{role: common.RoleCommonUser, doc: adminDoc, visible: false},
				{role: common.RoleAdminUser, doc: adminDoc, visible: true},
				{role: common.RoleAdminUser, doc: draft, visible: false},
			}
			for _, testCase := range cases {
				maxVisibility := DocumentMinVisibilityForRole(testCase.role)
				documents, err := GetVisibleDocuments(maxVisibility, "en")
				require.NoError(t, err)
				found := false
				for _, document := range documents {
					if document.Id == testCase.doc.Id {
						found = true
					}
					assert.NotEqual(t, draft.Id, document.Id, "drafts must never be listed")
				}
				assert.Equal(t, testCase.visible, found, "role %d visibility %d", testCase.role, testCase.doc.Visibility)

				_, err = GetVisibleDocumentById(testCase.doc.Id, maxVisibility, "en")
				if testCase.visible {
					assert.NoError(t, err, "role %d visibility %d", testCase.role, testCase.doc.Visibility)
				} else {
					assert.Error(t, err, "role %d visibility %d", testCase.role, testCase.doc.Visibility)
				}
			}

			// Missing translation falls back to the base language; an
			// existing translation is returned as-is.
			document, err := GetVisibleDocumentById(fallbackDoc.Id, DocumentVisibilityAdminUser, "zh")
			require.NoError(t, err)
			picked := PickDocumentTranslation(document.Translations, "zh")
			require.NotNil(t, picked)
			assert.Equal(t, "zh", picked.Lang)
			assert.Equal(t, "中文标题", picked.Title)

			document, err = GetVisibleDocumentById(publicDoc.Id, DocumentVisibilityAdminUser, "ja")
			require.NoError(t, err)
			picked = PickDocumentTranslation(document.Translations, "ja")
			require.NotNil(t, picked)
			assert.Equal(t, DocumentBaseLanguage, picked.Lang)
			assert.Equal(t, "Public EN", picked.Title)
		})
	}
}

// 保护 JSON 契约：translations 必须始终序列化为数组（可为空 []），
// 不能因 omitempty 或 nil 切片在响应中缺失或变成 null——前端按
// "字段一定存在" 编写，缺失会直接崩溃。
func TestDocumentTranslationsJSONAlwaysArray(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			useDocumentMatrixDB(t, dialect)
			topic := mustCreateTopic(t, 0)
			withTranslations := mustCreateDocument(t, topic.Id, DocumentVisibilityPublic, true, []DocumentTranslation{
				{Lang: DocumentBaseLanguage, Title: "Hello", Content: "hi"},
			})
			withoutTranslations := &Document{TopicId: topic.Id, Visibility: DocumentVisibilityPublic, IsPublished: true}
			require.NoError(t, withoutTranslations.Insert(nil))

			documents, _, err := GetDocuments("", 0, 0, 10)
			require.NoError(t, err)
			byId := make(map[int]*Document)
			for _, document := range documents {
				byId[document.Id] = document
			}
			for _, document := range []*Document{byId[withTranslations.Id], byId[withoutTranslations.Id]} {
				require.NotNil(t, document)
				payload, err := common.Marshal(document)
				require.NoError(t, err)
				assert.Contains(t, string(payload), `"translations":[`,
					"translations must always serialize as an array")
			}

			payload, err := common.Marshal(byId[withoutTranslations.Id])
			require.NoError(t, err)
			assert.Contains(t, string(payload), `"translations":[]`,
				"documents without translations must serialize an empty array")
		})
	}
}
