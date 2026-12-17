package selfupdate

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/irbis-sh/zen-desktop/internal/config"
)

type stubEmitter struct {
	availableCount int
	statuses       []UpdateStatus
}

func (s *stubEmitter) OnUpdateAvailable() {
	s.availableCount++
}

func (s *stubEmitter) OnUpdateStatusChanged(st UpdateStatus) {
	s.statuses = append(s.statuses, st)
}

func TestIsNewer(t *testing.T) {
	cases := []struct {
		current string
		target  string
		want    bool
		wantErr bool
	}{
		{"v0.21.1", "v0.22.0", true, false},
		{"v0.22.9", "v0.22.10", true, false},
		{"0.22.9", "0.22.10", true, false},
		{"v1.2.3", "v1.2.3", false, false},
		{"v1.2.3", "v1.2.2", false, false},
		{"v1.2.3", "v1.1.9", false, false},
		{"v1.2.3", "v0.9.9", false, false},
		{"v1.2.3", "v1.2.4-rc.1", false, true},
		{"development", "v1.0.0", false, true},
		{rollingPrefix + "99", rollingPrefix + "100", true, false},
		{rollingPrefix + "99", rollingPrefix + "99", false, false},
		{rollingPrefix + "99", rollingPrefix + "98", false, false},
		{rollingPrefix + "99", "v2.0.0", false, true},
	}

	for _, tc := range cases {
		su := SelfUpdater{version: tc.current}
		got, err := su.isNewer(tc.target)
		if (err != nil) != tc.wantErr {
			t.Fatalf("isNewer(%q -> %q) err=%v, wantErr=%v", tc.current, tc.target, err, tc.wantErr)
		}
		if !tc.wantErr && got != tc.want {
			t.Fatalf("isNewer(%q -> %q) = %v, want %v", tc.current, tc.target, got, tc.want)
		}
	}
}

func TestExpectedAssetNameWindows(t *testing.T) {
	if name, kind := expectedAssetName("windows", "amd64", false); name != "Veilora-amd64-installer.exe" || kind != "installer" {
		t.Fatalf("unexpected amd64 installer asset: %s (%s)", name, kind)
	}
	if name, kind := expectedAssetName("windows", "arm64", false); name != "Veilora-arm64-installer.exe" || kind != "installer" {
		t.Fatalf("unexpected arm64 installer asset: %s (%s)", name, kind)
	}
	if name, kind := expectedAssetName("windows", "amd64", true); name != "Veilora_windows_amd64.zip" || kind != "portable" {
		t.Fatalf("unexpected amd64 portable asset: %s (%s)", name, kind)
	}
	if name, kind := expectedAssetName("windows", "arm64", true); name != "Veilora_windows_arm64.zip" || kind != "portable" {
		t.Fatalf("unexpected arm64 portable asset: %s (%s)", name, kind)
	}
}

func TestCheckDownloadVerifyAndFailureModes(t *testing.T) {
	payload := []byte("MZ-FAKE-VEILORA-INSTALLER-PAYLOAD-FOR-TEST")
	sum := sha256.Sum256(payload)
	goodHash := hex.EncodeToString(sum[:])

	var mode string
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/releases":
			rels := []githubRelease{
				{
					TagName:    "latest",
					Draft:      false,
					Prerelease: false,
				},
				{
					TagName:    "v9.9.9-beta.1",
					Prerelease: true,
				},
				{
					TagName: "v9.9.9",
					Draft:   true,
				},
				{
					TagName: "v0.22.10",
					Body:    "Release notes for v0.22.10",
					HTMLURL: srv.URL + "/releases/tag/v0.22.10",
					Assets: func() []githubAsset {
						if mode == "missingAsset" {
							return []githubAsset{{Name: "SHA256SUMS.txt", BrowserDownloadURL: srv.URL + "/SHA256SUMS.txt"}}
						}
						return []githubAsset{
							{Name: "Veilora-amd64-installer.exe", BrowserDownloadURL: srv.URL + "/Veilora-amd64-installer.exe", Size: int64(len(payload))},
							{Name: "SHA256SUMS.txt", BrowserDownloadURL: srv.URL + "/SHA256SUMS.txt"},
						}
					}(),
				},
			}
			_ = json.NewEncoder(w).Encode(rels)
		case "/SHA256SUMS.txt":
			if mode == "badHash" {
				_, _ = fmt.Fprintf(w, "%s  Veilora-amd64-installer.exe\n", strings.Repeat("0", 64))
				return
			}
			_, _ = fmt.Fprintf(w, "%s  Veilora-amd64-installer.exe\n", goodHash)
		case "/Veilora-amd64-installer.exe":
			if mode == "interrupt" {
				w.Header().Set("Content-Length", "999999")
				_, _ = w.Write(payload[:10])
				return
			}
			w.Header().Set("Content-Length", fmt.Sprintf("%d", len(payload)))
			_, _ = w.Write(payload)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	emitter := &stubEmitter{}
	su := &SelfUpdater{
		version:        "v0.22.9",
		goos:           "windows",
		goarch:         "amd64",
		isPortable:     false,
		releasesAPIURL: srv.URL + "/releases",
		httpClient:     srv.Client(),
		eventsEmitter:  emitter,
	}

	// 1. Check finds v0.22.10 (ignoring draft, prerelease, and 'latest')
	mode = "normal"
	st := su.CheckForUpdates(true)
	if st.State != UpdateStateAvailable || st.AvailableVersion != "v0.22.10" || st.AssetName != "Veilora-amd64-installer.exe" {
		t.Fatalf("unexpected check status: %+v", st)
	}

	// 2. Interrupted download reports downloadFailed
	mode = "interrupt"
	st = su.DownloadUpdate()
	if st.State != UpdateStateError || st.ErrorKind != "downloadFailed" {
		t.Fatalf("expected downloadFailed on interrupted stream, got %+v", st)
	}

	// 3. Retry succeeds & verifies SHA-256 -> Ready
	mode = "normal"
	st = su.DownloadUpdate()
	if st.State != UpdateStateReady || st.DownloadedPath == "" {
		t.Fatalf("expected Ready after retry, got %+v", st)
	}
	_ = os.Remove(st.DownloadedPath)

	// 4. Checksum mismatch rejected
	mode = "badHash"
	st = su.CheckForUpdates(true)
	if st.State != UpdateStateAvailable {
		t.Fatalf("expected Available, got %+v", st)
	}
	st = su.DownloadUpdate()
	if st.State != UpdateStateError || st.ErrorKind != "checksumMismatch" {
		t.Fatalf("expected checksumMismatch, got %+v", st)
	}

	// 5. Missing installer asset handled cleanly
	mode = "missingAsset"
	st = su.CheckForUpdates(true)
	if st.State != UpdateStateAvailable || st.AssetURL != "" {
		t.Fatalf("expected Available with empty AssetURL, got %+v", st)
	}
	st = su.DownloadUpdate()
	if st.State != UpdateStateError || st.ErrorKind != "missingAsset" {
		t.Fatalf("expected missingAsset error, got %+v", st)
	}
}

func TestScheduledWindowsUpdates(t *testing.T) {
	data := []byte("verified portable package")
	var requests int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.URL.Path == "/package" {
			_, _ = w.Write(data)
			return
		}
		_ = json.NewEncoder(w).Encode([]githubRelease{
			{TagName: "latest", Name: "Veilora " + rollingPrefix + "101"}, {TagName: "android-101"}, {TagName: "v3.0.0", Assets: []githubAsset{{Name: "app.apk"}}},
			{TagName: "v2.0.0", Assets: []githubAsset{{
				Name: "Veilora_windows_arm64.zip", BrowserDownloadURL: "http://" + r.Host + "/package",
				Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(data)), Size: int64(len(data)),
			}}},
		})
	}))
	defer server.Close()
	su := &SelfUpdater{cacheDir: t.TempDir(), version: "v1.0.0", goos: "windows", goarch: "arm64", isPortable: true,
		config: &config.Config{UpdatePolicy: config.UpdatePolicyDisabled}, eventsEmitter: &stubEmitter{},
		releasesAPIURL: server.URL, httpClient: server.Client()}
	su.runBackgroundCheck()
	if requests != 0 {
		t.Fatal("disabled policy contacted server")
	}
	su.config.UpdatePolicy = config.UpdatePolicyPrompt
	su.runBackgroundCheck()
	if s := su.GetStatus(); s.State != UpdateStateAvailable || s.AvailableVersion != "v2.0.0" || requests != 1 {
		t.Fatalf("prompt policy: %+v", s)
	}
	su.config.UpdatePolicy = config.UpdatePolicyAutomatic
	su.runBackgroundCheck()
	s := su.GetStatus()
	if s.State != UpdateStateReady || requests != 2 {
		t.Fatalf("auto download: %+v", s)
	}
	defer os.Remove(s.DownloadedPath)
	if path, err := su.downloadAndVerifyFile(su.cachedRel); err != nil || path != s.DownloadedPath || requests != 2 {
		t.Fatalf("download was not reused: %q %v", path, err)
	}
	if err := os.WriteFile(s.DownloadedPath, []byte("modified"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := su.LaunchInstallerOrApply(); err == nil || su.GetStatus().ErrorKind != "checksumMismatch" {
		t.Fatal("changed package was not rejected")
	}
	su.version = rollingPrefix + "100"
	if st := su.CheckForUpdates(true); st.AvailableVersion != rollingPrefix+"101" {
		t.Fatalf("rolling build did not select latest: %+v", st)
	}
}

func TestStableWindowsDoesNotSwitchChannels(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode([]githubRelease{{TagName: "latest", Name: "Veilora rolling build 115"}})
	}))
	defer server.Close()
	su := &SelfUpdater{cacheDir: t.TempDir(), version: "v1.0.0", goos: "windows", goarch: "amd64",
		config: &config.Config{UpdatePolicy: config.UpdatePolicyAutomatic}, eventsEmitter: &stubEmitter{},
		releasesAPIURL: server.URL, httpClient: server.Client()}
	if st := su.CheckForUpdates(true); st.State != UpdateStateError || st.ErrorKind != "rollingOnly" || st.DownloadedPath != "" {
		t.Fatalf("unexpected stable update result: %+v", st)
	}
}

func TestRollingReleaseAfterAndroidPage(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("per_page") != "100" {
			t.Error("lost page size")
		}
		if r.URL.Query().Get("page") == "1" {
			w.Header().Set("Link", `<https://example.invalid/?page=2>; rel="next"`)
			fmt.Fprint(w, `[{"tag_name":"android-v1.0.0-34"}]`)
			return
		}
		fmt.Fprint(w, `[{"tag_name":"latest","name":"Veilora rolling build 121"}]`)
	}))
	defer srv.Close()
	su := &SelfUpdater{version: "rolling build 120", goos: "windows", goarch: "amd64", httpClient: srv.Client(), releasesAPIURL: srv.URL + "?per_page=100"}
	rel, _, err := su.fetchLatestStableRelease()
	if err != nil || rel.Version != "rolling build 121" {
		t.Fatalf("page two: %+v %v", rel, err)
	}
}
