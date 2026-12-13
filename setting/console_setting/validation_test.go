package console_setting

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidateAnnouncementsPopupField(t *testing.T) {
	tests := []struct {
		name    string
		payload string
		wantErr string
	}{
		{
			name:    "omitted popup field remains valid",
			payload: `[{"id":1,"content":"Legacy announcement","publishDate":"2026-12-13T10:00:00Z","type":"default"}]`,
		},
		{
			name:    "boolean popup values are valid",
			payload: `[{"id":1,"content":"Popup announcement","publishDate":"2026-12-13T10:00:00Z","type":"warning","popup":true},{"id":2,"content":"Normal announcement","publishDate":"2026-12-13T09:00:00Z","type":"default","popup":false}]`,
		},
		{
			name:    "string popup value is rejected",
			payload: `[{"id":1,"content":"Invalid popup","publishDate":"2026-12-13T10:00:00Z","popup":"true"}]`,
			wantErr: "Announcement #1 has an invalid popup value",
		},
		{
			name:    "numeric popup value is rejected",
			payload: `[{"id":1,"content":"Valid first","publishDate":"2026-12-13T10:00:00Z","popup":true},{"id":2,"content":"Invalid second","publishDate":"2026-12-13T11:00:00Z","popup":1}]`,
			wantErr: "Announcement #2 has an invalid popup value",
		},
		{
			name:    "null popup value is rejected",
			payload: `[{"id":1,"content":"Invalid null popup","publishDate":"2026-12-13T10:00:00Z","popup":null}]`,
			wantErr: "Announcement #1 has an invalid popup value",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateConsoleSettings(tc.payload, "Announcements")
			if tc.wantErr == "" {
				require.NoError(t, err)
				return
			}
			require.Error(t, err)
			assert.Equal(t, tc.wantErr, err.Error())
		})
	}
}

func TestGetAnnouncementsPreservesPopupAndSortsDescending(t *testing.T) {
	cs := GetConsoleSetting()
	original := cs.Announcements
	t.Cleanup(func() {
		cs.Announcements = original
	})

	cs.Announcements = `[
		{"id":1,"content":"Older popup","publishDate":"2026-12-12T08:00:00Z","type":"default","popup":true},
		{"id":2,"content":"Newer normal","publishDate":"2026-12-13T08:00:00Z","type":"ongoing","popup":false},
		{"id":3,"content":"Newest popup","publishDate":"2026-12-13T12:00:00Z","type":"warning","popup":true}
	]`

	items := GetAnnouncements()
	require.Len(t, items, 3)

	assert.Equal(t, "Newest popup", items[0]["content"])
	assert.Equal(t, true, items[0]["popup"])

	assert.Equal(t, "Newer normal", items[1]["content"])
	assert.Equal(t, false, items[1]["popup"])

	assert.Equal(t, "Older popup", items[2]["content"])
	assert.Equal(t, true, items[2]["popup"])
}
