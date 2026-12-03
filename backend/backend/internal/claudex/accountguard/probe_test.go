package accountguard

import (
	"context"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"testing"
)

func TestOAuthProbeRequiresCompletedText(t *testing.T) {
	account := target{id: 20, platform: "openai", models: []string{"gpt-6.1-sol", "gpt-image-1"}}
	for _, tc := range []struct {
		name   string
		result service.ScheduledTestResult
		ok     bool
	}{
		{"answered", service.ScheduledTestResult{Status: "success", ResponseText: "OK"}, true},
		{"empty stream", service.ScheduledTestResult{Status: "success"}, false},
		{"upstream failed", service.ScheduledTestResult{Status: "failed", ResponseText: "partial", ErrorMessage: "HTTP 500"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := probeOAuth(context.Background(), account, func(ctx context.Context, id int64, model string) (*service.ScheduledTestResult, error) {
				if id != 20 || model != "gpt-6.1-sol" {
					t.Fatalf("probed wrong account or model: %d %s", id, model)
				}
				if _, bounded := ctx.Deadline(); !bounded {
					t.Fatal("probe has no deadline")
				}
				return &tc.result, nil
			})
			if (err == nil) != tc.ok {
				t.Fatalf("unexpected probe result: %v", err)
			}
		})
	}
}
