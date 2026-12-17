package selfupdate

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/irbis-sh/zen-desktop/internal/config"
)

// NoSelfUpdate is set to "true" for builds distributed to package managers to prevent auto-updating.
// It is typed as a string because the linker allows only setting string variables at compile time.
var NoSelfUpdate = "false"

// RollingBuild is set only for Windows binaries published under the mutable latest tag.
var RollingBuild = "0"

const rollingPrefix = "rolling build "

func rollingNumber(version string) (uint64, bool) {
	raw, ok := strings.CutPrefix(version, rollingPrefix)
	n, err := strconv.ParseUint(raw, 10, 64)
	return n, ok && err == nil && n > 0
}

const (
	// DefaultReleasesAPIURL points to the official quntaniks/veilora GitHub Releases endpoint.
	DefaultReleasesAPIURL = "https://api.github.com/repos/quntaniks/veilora/releases?per_page=100"
	// OfficialReleasesPageURL is the public GitHub Releases page for Veilora.
	OfficialReleasesPageURL = "https://github.com/quntaniks/veilora/releases"
	// checkInterval sets the cache/background frequency for update checks.
	checkInterval = 6 * time.Hour
	// httpTimeout is the timeout for HTTP requests when checking for updates and downloading update files.
	httpTimeout = 5 * time.Minute
	// checksumAssetName is the trusted release checksums file attached to each release.
	checksumAssetName = "SHA256SUMS.txt"
	// manifestAssetName is an optional per-release manifest attached to each release.
	manifestAssetName = "manifest.json"
)

// UpdateState represents the lifecycle state of the in-app updater.
type UpdateState string

const (
	UpdateStateIdle        UpdateState = "idle"
	UpdateStateChecking    UpdateState = "checking"
	UpdateStateUpToDate    UpdateState = "upToDate"
	UpdateStateAvailable   UpdateState = "available"
	UpdateStateDownloading UpdateState = "downloading"
	UpdateStateReady       UpdateState = "ready"
	UpdateStateError       UpdateState = "error"
	UpdateStateDisabled    UpdateState = "disabled"
)

// UpdateStatus is emitted to the frontend and returned by manual update checks.
type UpdateStatus struct {
	State            UpdateState `json:"state"`
	CurrentVersion   string      `json:"currentVersion"`
	AvailableVersion string      `json:"availableVersion,omitempty"`
	ReleaseNotes     string      `json:"releaseNotes,omitempty"`
	ReleaseURL       string      `json:"releaseURL,omitempty"`
	AssetName        string      `json:"assetName,omitempty"`
	AssetURL         string      `json:"assetURL,omitempty"`
	ExpectedSHA256   string      `json:"expectedSHA256,omitempty"`
	DownloadedBytes  int64       `json:"downloadedBytes,omitempty"`
	TotalBytes       int64       `json:"totalBytes,omitempty"`
	DownloadedPath   string      `json:"downloadedPath,omitempty"`
	InstallKind      string      `json:"installKind,omitempty"` // "installer" | "portable"
	NoSelfUpdate     bool        `json:"noSelfUpdate"`
	IsPortable       bool        `json:"isPortable"`
	Error            string      `json:"error,omitempty"`
	ErrorKind        string      `json:"errorKind,omitempty"`
}

type githubAsset struct {
	Digest             string `json:"digest"`
	Name               string `json:"name"`
	BrowserDownloadURL string `json:"browser_download_url"`
	Size               int64  `json:"size"`
}

type githubRelease struct {
	TagName    string        `json:"tag_name"`
	Name       string        `json:"name"`
	Body       string        `json:"body"`
	HTMLURL    string        `json:"html_url"`
	Draft      bool          `json:"draft"`
	Prerelease bool          `json:"prerelease"`
	Assets     []githubAsset `json:"assets"`
}

type release struct {
	Version     string `json:"version"`
	Description string `json:"description"`
	ReleaseURL  string `json:"releaseURL"`
	AssetName   string `json:"assetName"`
	AssetURL    string `json:"assetURL"`
	AssetSize   int64  `json:"assetSize"`
	SHA256      string `json:"sha256"`
	InstallKind string `json:"installKind"`
}

type httpClient interface {
	Do(req *http.Request) (*http.Response, error)
}

type eventsEmitter interface {
	OnUpdateAvailable()
	OnUpdateStatusChanged(status UpdateStatus)
}

// SelfUpdater coordinates version checks, asset selection, SHA-256 verification, and safe installation.
type SelfUpdater struct {
	version        string
	goos           string
	goarch         string
	isPortable     bool
	releasesAPIURL string
	cacheDir       string
	config         *config.Config
	httpClient     httpClient
	eventsEmitter  eventsEmitter

	mu           sync.Mutex
	status       UpdateStatus
	lastChecked  time.Time
	cachedRel    *release
	execUpdateMu sync.Mutex
}

// NewSelfUpdater creates a SelfUpdater. Returns nil if NoSelfUpdate is enabled or running in development mode.
func NewSelfUpdater(appConfig *config.Config, eventsEmitter eventsEmitter) (*SelfUpdater, error) {
	if NoSelfUpdate == "true" {
		log.Printf("NoSelfUpdate=true; self-updates disabled")
		return nil, nil
	}
	if appConfig == nil {
		return nil, errors.New("config is nil")
	}
	if config.Version == "" {
		return nil, errors.New("config.Version is empty")
	}
	if eventsEmitter == nil {
		return nil, errors.New("eventsEmitter is nil")
	}
	if config.Version == "development" {
		log.Printf("config.Version=development; self-updates disabled")
		return nil, nil
	}

	apiURL := strings.TrimSpace(os.Getenv("VEILORA_UPDATE_URL"))
	if apiURL == "" {
		apiURL = DefaultReleasesAPIURL
	}

	version := config.Version
	if _, rolling := rollingNumber(rollingPrefix + RollingBuild); rolling {
		version = rollingPrefix + RollingBuild
	}
	portable := detectPortableInstall()
	u := &SelfUpdater{
		version:        version,
		goos:           runtime.GOOS,
		goarch:         runtime.GOARCH,
		isPortable:     portable,
		releasesAPIURL: apiURL,
		config:         appConfig,
		httpClient: &http.Client{
			Timeout: httpTimeout,
		},
		eventsEmitter: eventsEmitter,
		status: UpdateStatus{
			State:          UpdateStateIdle,
			CurrentVersion: version,
			ReleaseURL:     OfficialReleasesPageURL,
			NoSelfUpdate:   false,
			IsPortable:     portable,
		},
	}
	if dir, err := os.UserCacheDir(); err == nil {
		u.cacheDir = filepath.Join(dir, "Veilora", "updates")
	}
	return u, nil
}

// IsPortableInstall reports whether the running binary appears to be a portable build (no uninstaller beside it).
func IsPortableInstall() bool {
	return detectPortableInstall()
}

func detectPortableInstall() bool {
	if runtime.GOOS != "windows" {
		return false
	}
	execPath, err := getExecPath()
	if err != nil {
		return false
	}
	uninstaller := filepath.Join(filepath.Dir(execPath), "uninstall.exe")
	_, err = os.Stat(uninstaller)
	return os.IsNotExist(err)
}

// GetStatus returns a snapshot of the current updater status.
func (su *SelfUpdater) GetStatus() UpdateStatus {
	su.mu.Lock()
	defer su.mu.Unlock()
	return su.status
}

func (su *SelfUpdater) setStatus(next UpdateStatus) {
	su.mu.Lock()
	su.status = next
	su.mu.Unlock()
	if su.eventsEmitter != nil {
		su.eventsEmitter.OnUpdateStatusChanged(next)
	}
}

// RunScheduledUpdateChecks checks for stable updates shortly after startup and periodically thereafter.
func (su *SelfUpdater) RunScheduledUpdateChecks() {
	time.Sleep(3 * time.Second)

	su.runBackgroundCheck()

	ticker := time.NewTicker(checkInterval)
	defer ticker.Stop()

	for range ticker.C {
		su.runBackgroundCheck()
	}
}

func (su *SelfUpdater) runBackgroundCheck() {
	if su.config.GetUpdatePolicy() == config.UpdatePolicyDisabled {
		return
	}
	status := su.CheckForUpdates(false)
	if status.State != UpdateStateAvailable {
		return
	}
	if su.eventsEmitter != nil {
		su.eventsEmitter.OnUpdateAvailable()
	}
	if su.config.GetUpdatePolicy() == config.UpdatePolicyAutomatic && status.AssetURL != "" {
		su.DownloadUpdate()
	}
}

// CheckForUpdates checks the stable release channel. Manual checks bypass the 6h cache.
func (su *SelfUpdater) CheckForUpdates(manual bool) UpdateStatus {
	su.execUpdateMu.Lock()
	defer su.execUpdateMu.Unlock()

	if NoSelfUpdate == "true" {
		s := UpdateStatus{
			State:          UpdateStateDisabled,
			CurrentVersion: su.version,
			ReleaseURL:     OfficialReleasesPageURL,
			NoSelfUpdate:   true,
			IsPortable:     su.isPortable,
		}
		su.setStatus(s)
		return s
	}

	su.mu.Lock()
	current := su.status
	lastChecked := su.lastChecked
	cached := su.cachedRel
	su.mu.Unlock()

	if !manual && cached != nil && time.Since(lastChecked) < checkInterval {
		return current
	}

	if current.State == UpdateStateReady {
		if _, err := os.Stat(current.DownloadedPath); err == nil {
			return current
		}
	}

	su.setStatus(UpdateStatus{
		State:          UpdateStateChecking,
		CurrentVersion: su.version,
		ReleaseURL:     OfficialReleasesPageURL,
		IsPortable:     su.isPortable,
	})

	rel, errKind, err := su.fetchLatestStableRelease()
	if err != nil {
		next := UpdateStatus{
			State:          UpdateStateError,
			CurrentVersion: su.version,
			ReleaseURL:     OfficialReleasesPageURL,
			IsPortable:     su.isPortable,
			Error:          err.Error(),
			ErrorKind:      errKind,
		}
		su.setStatus(next)
		return next
	}

	su.mu.Lock()
	su.lastChecked = time.Now()
	su.cachedRel = rel
	su.mu.Unlock()

	if rel == nil {
		next := UpdateStatus{
			State:          UpdateStateUpToDate,
			CurrentVersion: su.version,
			ReleaseURL:     OfficialReleasesPageURL,
			IsPortable:     su.isPortable,
		}
		su.setStatus(next)
		return next
	}

	newer, err := isNewerVersion(su.version, rel.Version)
	if err != nil {
		next := UpdateStatus{
			State:          UpdateStateError,
			CurrentVersion: su.version,
			ReleaseURL:     rel.ReleaseURL,
			IsPortable:     su.isPortable,
			Error:          fmt.Sprintf("invalid version metadata: %v", err),
			ErrorKind:      "unreachable",
		}
		su.setStatus(next)
		return next
	}

	if !newer {
		next := UpdateStatus{
			State:          UpdateStateUpToDate,
			CurrentVersion: su.version,
			ReleaseURL:     rel.ReleaseURL,
			IsPortable:     su.isPortable,
		}
		su.setStatus(next)
		return next
	}

	next := UpdateStatus{
		State:            UpdateStateAvailable,
		CurrentVersion:   su.version,
		AvailableVersion: rel.Version,
		ReleaseNotes:     rel.Description,
		ReleaseURL:       rel.ReleaseURL,
		AssetName:        rel.AssetName,
		AssetURL:         rel.AssetURL,
		ExpectedSHA256:   rel.SHA256,
		TotalBytes:       rel.AssetSize,
		InstallKind:      rel.InstallKind,
		IsPortable:       su.isPortable,
	}
	su.setStatus(next)
	return next
}

// DownloadUpdate downloads the compatible asset and verifies its SHA-256 before marking it Ready.
func (su *SelfUpdater) DownloadUpdate() UpdateStatus {
	su.execUpdateMu.Lock()
	defer su.execUpdateMu.Unlock()

	su.mu.Lock()
	cur := su.status
	rel := su.cachedRel
	su.mu.Unlock()

	if cur.State == UpdateStateReady && cur.DownloadedPath != "" {
		if _, err := os.Stat(cur.DownloadedPath); err == nil {
			return cur
		}
	}

	if rel != nil {
		if newer, err := su.isNewer(rel.Version); err != nil || !newer || cur.AvailableVersion != rel.Version {
			return cur
		}
	}
	if rel == nil || rel.AssetURL == "" {
		next := UpdateStatus{
			State:            UpdateStateError,
			CurrentVersion:   su.version,
			AvailableVersion: cur.AvailableVersion,
			ReleaseNotes:     cur.ReleaseNotes,
			ReleaseURL:       cur.ReleaseURL,
			IsPortable:       su.isPortable,
			Error:            "No compatible installer asset was found for this release.",
			ErrorKind:        "missingAsset",
		}
		su.setStatus(next)
		return next
	}

	if rel.SHA256 == "" {
		next := UpdateStatus{
			State:            UpdateStateError,
			CurrentVersion:   su.version,
			AvailableVersion: rel.Version,
			ReleaseNotes:     rel.Description,
			ReleaseURL:       rel.ReleaseURL,
			AssetName:        rel.AssetName,
			AssetURL:         rel.AssetURL,
			InstallKind:      rel.InstallKind,
			IsPortable:       su.isPortable,
			Error:            "Release integrity metadata (SHA-256) is missing; refusing unverified download.",
			ErrorKind:        "checksumMismatch",
		}
		su.setStatus(next)
		return next
	}

	su.setStatus(UpdateStatus{
		State:            UpdateStateDownloading,
		CurrentVersion:   su.version,
		AvailableVersion: rel.Version,
		ReleaseNotes:     rel.Description,
		ReleaseURL:       rel.ReleaseURL,
		AssetName:        rel.AssetName,
		AssetURL:         rel.AssetURL,
		ExpectedSHA256:   rel.SHA256,
		TotalBytes:       rel.AssetSize,
		InstallKind:      rel.InstallKind,
		IsPortable:       su.isPortable,
	})

	downloadedPath, err := su.downloadAndVerifyFile(rel)
	if err != nil {
		errKind := "downloadFailed"
		if strings.Contains(err.Error(), "hash mismatch") {
			errKind = "checksumMismatch"
		}
		next := UpdateStatus{
			State:            UpdateStateError,
			CurrentVersion:   su.version,
			AvailableVersion: rel.Version,
			ReleaseNotes:     rel.Description,
			ReleaseURL:       rel.ReleaseURL,
			AssetName:        rel.AssetName,
			AssetURL:         rel.AssetURL,
			ExpectedSHA256:   rel.SHA256,
			TotalBytes:       rel.AssetSize,
			InstallKind:      rel.InstallKind,
			IsPortable:       su.isPortable,
			Error:            err.Error(),
			ErrorKind:        errKind,
		}
		su.setStatus(next)
		return next
	}

	next := UpdateStatus{
		State:            UpdateStateReady,
		CurrentVersion:   su.version,
		AvailableVersion: rel.Version,
		ReleaseNotes:     rel.Description,
		ReleaseURL:       rel.ReleaseURL,
		AssetName:        rel.AssetName,
		AssetURL:         rel.AssetURL,
		ExpectedSHA256:   rel.SHA256,
		DownloadedBytes:  rel.AssetSize,
		TotalBytes:       rel.AssetSize,
		DownloadedPath:   downloadedPath,
		InstallKind:      rel.InstallKind,
		IsPortable:       su.isPortable,
	}
	su.setStatus(next)
	return next
}

// LaunchInstallerOrApply starts the verified Windows installer (or applies the portable archive).
// For Windows NSIS installers, the caller must immediately shut down Veilora so the installer can replace Veilora.exe.
func (su *SelfUpdater) LaunchInstallerOrApply() (shouldRestartSelf bool, err error) {
	su.execUpdateMu.Lock()
	defer su.execUpdateMu.Unlock()

	su.mu.Lock()
	cur := su.status
	su.mu.Unlock()

	if cur.State != UpdateStateReady || cur.DownloadedPath == "" {
		return false, errors.New("no verified update package is ready to install")
	}

	// A package may sit in the temp directory for hours before the user accepts.
	if err := verifyStagedPackage(cur.DownloadedPath, su.cachedRel); err != nil {
		cur.State = UpdateStateError
		cur.DownloadedPath = ""
		cur.ErrorKind = "checksumMismatch"
		cur.Error = err.Error()
		su.setStatus(cur)
		return false, err
	}

	if cur.InstallKind == "installer" && su.goos == "windows" {
		cmd := exec.Command(cur.DownloadedPath) // #nosec G204 -- cur.DownloadedPath was created and SHA-256 verified by SelfUpdater
		if err := cmd.Start(); err != nil {
			return false, fmt.Errorf("start installer: %w", err)
		}
		return false, nil
	}

	switch su.goos {
	case "darwin":
		if err := su.applyUpdateForDarwin(cur.DownloadedPath); err != nil {
			return false, fmt.Errorf("apply update: %w", err)
		}
	case "windows", "linux":
		if err := su.applyUpdateForWindowsOrLinux(cur.DownloadedPath); err != nil {
			return false, fmt.Errorf("apply update: %w", err)
		}
	default:
		return false, fmt.Errorf("unsupported platform: %s", su.goos)
	}
	_ = os.Remove(cur.DownloadedPath)
	return true, nil
}

func verifyStagedPackage(path string, rel *release) error {
	f, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("open downloaded update: %w", err)
	}
	defer f.Close()
	hash := sha256.New()
	if _, err := io.Copy(hash, f); err != nil {
		return fmt.Errorf("read downloaded update: %w", err)
	}
	if rel == nil || hex.EncodeToString(hash.Sum(nil)) != rel.SHA256 {
		return errors.New("downloaded update has changed; download it again")
	}
	return nil
}

func (su *SelfUpdater) releasePage(page int) ([]githubRelease, bool, string, error) {
	req, err := http.NewRequest(http.MethodGet, su.releasesAPIURL, nil) // #nosec G704 -- releasesAPIURL defaults to official GitHub API
	if err != nil {
		return nil, false, "unreachable", fmt.Errorf("create request: %w", err)
	}
	query := req.URL.Query()
	query.Set("page", strconv.Itoa(page))
	req.URL.RawQuery = query.Encode()
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "Veilora-Desktop")

	resp, err := su.httpClient.Do(req)
	if err != nil {
		if isOfflineErr(err) {
			return nil, false, "offline", errors.New("you appear to be offline; check your network connection and try again")
		}
		return nil, false, "unreachable", fmt.Errorf("unable to reach the release service: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, false, "unreachable", fmt.Errorf("release service returned HTTP %d", resp.StatusCode)
	}

	var releases []githubRelease
	if err := json.NewDecoder(resp.Body).Decode(&releases); err != nil {
		return nil, false, "unreachable", fmt.Errorf("decode release list: %w", err)
	}

	// Only follow pagination on the configured endpoint, never arbitrary Link URLs.
	return releases, strings.Contains(resp.Header.Get("Link"), `rel="next"`), "", nil
}

func (su *SelfUpdater) fetchLatestStableRelease() (*release, string, error) {
	var releases []githubRelease
	for page := 1; ; page++ {
		if page > 100 {
			return nil, "unreachable", errors.New("release pagination limit exceeded")
		}
		rows, more, reason, err := su.releasePage(page)
		if err != nil {
			return nil, reason, err
		}
		releases = append(releases, rows...)
		if !more || len(rows) == 0 {
			break
		}
		if _, rolling := rollingNumber(su.version); rolling && slices.ContainsFunc(rows, func(r githubRelease) bool { return r.TagName == "latest" && !r.Draft && !r.Prerelease }) {
			break
		}
	}
	expectedAsset, installKind := expectedAssetName(su.goos, su.goarch, su.isPortable)
	_, rolling := rollingNumber(su.version)
	var best, fallback, rollingRelease *githubRelease
	for i := range releases {
		r := &releases[i]
		if r.Draft || r.Prerelease {
			continue
		}
		if r.TagName == "latest" {
			rollingRelease = r
		}
		if rolling {
			label := strings.TrimPrefix(r.Name, "Veilora ")
			if _, valid := rollingNumber(label); r.TagName == "latest" && valid {
				r.TagName = label
				best = r
				break
			}
			continue
		}
		if _, _, _, err := parseSemver(r.TagName); err != nil {
			continue
		}
		if fallback == nil {
			fallback = r
		} else if newer, _ := isNewerVersion(fallback.TagName, r.TagName); newer {
			fallback = r
		}
		if !slices.ContainsFunc(r.Assets, func(a githubAsset) bool {
			return a.Name == expectedAsset && a.BrowserDownloadURL != ""
		}) {
			continue
		}
		if best == nil {
			best = r
			continue
		}
		newer, err := isNewerVersion(best.TagName, r.TagName)
		if err == nil && newer {
			best = r
		}
	}

	if best == nil && rolling {
		return nil, "unreachable", errors.New("rolling release metadata unavailable")
	}
	if best == nil {
		best = fallback
	}
	if best == nil {
		if su.goos == "windows" && rollingRelease != nil {
			return nil, "rollingOnly", errors.New("no stable Windows release is published. Choose a rolling build below to switch channels")
		}
		return nil, "unreachable", errors.New("no published stable release found")
	}
	var targetAsset *githubAsset
	var checksumAsset *githubAsset
	var manifestAsset *githubAsset

	for i := range best.Assets {
		a := &best.Assets[i]
		switch a.Name {
		case expectedAsset:
			targetAsset = a
		case checksumAssetName:
			checksumAsset = a
		case manifestAssetName:
			manifestAsset = a
		}
	}

	relURL := best.HTMLURL
	if relURL == "" {
		relURL = OfficialReleasesPageURL
	}

	if targetAsset == nil {
		return &release{
			Version:     best.TagName,
			Description: best.Body,
			ReleaseURL:  relURL,
			AssetName:   expectedAsset,
			InstallKind: installKind,
		}, "", nil
	}

	var expectedHash string
	if checksumAsset != nil {
		hashes, err := su.fetchChecksums(checksumAsset.BrowserDownloadURL)
		if err == nil {
			expectedHash = hashes[targetAsset.Name]
		}
	}
	if expectedHash == "" && manifestAsset != nil {
		if h, err := su.fetchHashFromManifest(manifestAsset.BrowserDownloadURL, targetAsset.Name); err == nil {
			expectedHash = h
		}
	}

	if digest, ok := strings.CutPrefix(targetAsset.Digest, "sha256:"); ok {
		if decoded, err := hex.DecodeString(digest); err != nil || len(decoded) != sha256.Size ||
			(expectedHash != "" && !strings.EqualFold(digest, expectedHash)) {
			return nil, "checksumMismatch", errors.New("release checksum metadata is inconsistent")
		}
		expectedHash = digest
	}
	return &release{
		Version:     best.TagName,
		Description: best.Body,
		ReleaseURL:  relURL,
		AssetName:   targetAsset.Name,
		AssetURL:    targetAsset.BrowserDownloadURL,
		AssetSize:   targetAsset.Size,
		SHA256:      strings.ToLower(strings.TrimSpace(expectedHash)),
		InstallKind: installKind,
	}, "", nil
}

func expectedAssetName(goos, goarch string, isPortable bool) (name string, installKind string) {
	switch goos {
	case "windows":
		if isPortable {
			return fmt.Sprintf("Veilora_windows_%s.zip", goarch), "portable"
		}
		return fmt.Sprintf("Veilora-%s-installer.exe", goarch), "installer"
	case "darwin":
		return fmt.Sprintf("Veilora_darwin_%s.tar.gz", goarch), "portable"
	default:
		return fmt.Sprintf("Veilora_%s_%s.tar.gz", goos, goarch), "portable"
	}
}

func (su *SelfUpdater) fetchChecksums(url string) (map[string]string, error) {
	req, err := http.NewRequest(http.MethodGet, url, nil) // #nosec G704 -- URL comes from the release asset list
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Veilora-Desktop")
	resp, err := su.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("checksum request failed: HTTP %d", resp.StatusCode)
	}

	out := make(map[string]string)
	scanner := bufio.NewScanner(resp.Body)
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) >= 2 {
			hash := strings.ToLower(strings.TrimSpace(fields[0]))
			file := filepath.Base(strings.TrimPrefix(fields[1], "*"))
			if len(hash) == 64 {
				out[file] = hash
			}
		}
	}
	return out, scanner.Err()
}

func (su *SelfUpdater) fetchHashFromManifest(url, assetName string) (string, error) {
	req, err := http.NewRequest(http.MethodGet, url, nil) // #nosec G704 -- URL comes from the release asset list
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "Veilora-Desktop")
	resp, err := su.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("manifest request failed: HTTP %d", resp.StatusCode)
	}

	var m struct {
		Assets map[string]struct {
			SHA256 string `json:"sha256"`
		} `json:"assets"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&m); err != nil {
		return "", err
	}
	if entry, ok := m.Assets[assetName]; ok {
		return entry.SHA256, nil
	}
	return "", nil
}

// isNewer compares the updater's current version against target version using semantic version rules.
func (su *SelfUpdater) isNewer(version string) (bool, error) {
	return isNewerVersion(su.version, version)
}

func isNewerVersion(current, candidate string) (bool, error) {
	if installed, rolling := rollingNumber(current); rolling {
		next, valid := rollingNumber(candidate)
		if !valid {
			return false, errors.New("expected rolling build number")
		}
		return next > installed, nil
	}
	cMaj, cMin, cPat, err := parseSemver(current)
	if err != nil {
		return false, fmt.Errorf("parse current version (%s): %w", current, err)
	}
	nMaj, nMin, nPat, err := parseSemver(candidate)
	if err != nil {
		return false, fmt.Errorf("parse new version (%s): %w", candidate, err)
	}
	if nMaj != cMaj {
		return nMaj > cMaj, nil
	}
	if nMin != cMin {
		return nMin > cMin, nil
	}
	return nPat > cPat, nil
}

func parseSemver(raw string) (major, minor, patch int, err error) {
	trimmed := strings.TrimSpace(raw)
	trimmed = strings.TrimPrefix(trimmed, "v")
	if trimmed == "" || strings.ContainsAny(trimmed, "-+") {
		return 0, 0, 0, fmt.Errorf("not a stable semver: %q", raw)
	}
	parts := strings.Split(trimmed, ".")
	if len(parts) != 3 {
		return 0, 0, 0, fmt.Errorf("expected major.minor.patch: %q", raw)
	}
	major, err = strconv.Atoi(parts[0])
	if err != nil || major < 0 {
		return 0, 0, 0, fmt.Errorf("invalid major version: %q", raw)
	}
	minor, err = strconv.Atoi(parts[1])
	if err != nil || minor < 0 {
		return 0, 0, 0, fmt.Errorf("invalid minor version: %q", raw)
	}
	patch, err = strconv.Atoi(parts[2])
	if err != nil || patch < 0 {
		return 0, 0, 0, fmt.Errorf("invalid patch version: %q", raw)
	}
	return major, minor, patch, nil
}

func isOfflineErr(err error) bool {
	var netErr net.Error
	if errors.As(err, &netErr) {
		return true
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "no such host") ||
		strings.Contains(msg, "network is unreachable") ||
		strings.Contains(msg, "connection refused")
}

func (su *SelfUpdater) downloadAndVerifyFile(rel *release) (fileName string, err error) {
	ext := filepath.Ext(rel.AssetName)
	if strings.HasSuffix(rel.AssetName, ".tar.gz") {
		ext = ".tar.gz"
	}
	if ext != ".exe" && ext != ".zip" && ext != ".tar.gz" {
		return "", fmt.Errorf("unsupported update asset format: %s", ext)
	}

	// Reuse a verified download across launches until the user accepts it.
	var dir, cached string
	if su.goos == "windows" && su.cacheDir != "" {
		if err := os.MkdirAll(su.cacheDir, 0700); err == nil {
			dir = su.cacheDir
			cached = filepath.Join(dir, filepath.Base(rel.AssetName))
			if info, err := os.Lstat(cached); err == nil && info.Mode().IsRegular() && verifyStagedPackage(cached, rel) == nil {
				return cached, nil
			}
		}
	}
	tmpFile, err := os.CreateTemp(dir, "veilora-update-*"+ext)
	if err != nil {
		return "", fmt.Errorf("create temporary file: %w", err)
	}
	defer func() {
		tmpFile.Close()
		if err != nil {
			os.Remove(tmpFile.Name()) // #nosec G703 -- generated by os.CreateTemp
		}
	}()

	req, err := http.NewRequest(http.MethodGet, rel.AssetURL, nil) // #nosec G704 -- URL from verified GitHub release
	if err != nil {
		return "", fmt.Errorf("create request: %w", err)
	}
	req.Header.Add("Accept", "application/octet-stream")
	req.Header.Set("User-Agent", "Veilora-Desktop")

	resp, err := su.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("download interrupted: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download failed with HTTP %d", resp.StatusCode)
	}

	total := resp.ContentLength
	if total <= 0 {
		total = rel.AssetSize
	}

	buf := make([]byte, 32*1024)
	var downloaded int64
	lastEmit := time.Now()
	hasher := sha256.New()

	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			if _, wErr := tmpFile.Write(buf[:n]); wErr != nil {
				return "", fmt.Errorf("write update file: %w", wErr)
			}
			_, _ = hasher.Write(buf[:n])
			downloaded += int64(n)
			if time.Since(lastEmit) >= 120*time.Millisecond {
				lastEmit = time.Now()
				su.setStatus(UpdateStatus{
					State:            UpdateStateDownloading,
					CurrentVersion:   su.version,
					AvailableVersion: rel.Version,
					ReleaseNotes:     rel.Description,
					ReleaseURL:       rel.ReleaseURL,
					AssetName:        rel.AssetName,
					AssetURL:         rel.AssetURL,
					ExpectedSHA256:   rel.SHA256,
					DownloadedBytes:  downloaded,
					TotalBytes:       total,
					InstallKind:      rel.InstallKind,
					IsPortable:       su.isPortable,
				})
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			return "", fmt.Errorf("download interrupted: %w", readErr)
		}
	}

	calculatedHash := hex.EncodeToString(hasher.Sum(nil))
	if calculatedHash != rel.SHA256 {
		return "", fmt.Errorf("hash mismatch: expected %s, got %s", rel.SHA256, calculatedHash)
	}

	if cached != "" {
		if err := tmpFile.Close(); err != nil {
			return "", fmt.Errorf("close downloaded file: %w", err)
		}
		if os.Rename(tmpFile.Name(), cached) == nil {
			return cached, nil
		}
	}
	return tmpFile.Name(), nil
}

func (su *SelfUpdater) applyUpdateForDarwin(tmpFile string) error {
	tempDir, err := os.MkdirTemp("", "unarchive-*")
	if err != nil {
		return fmt.Errorf("create temp unarchive dir: %w", err)
	}
	defer os.RemoveAll(tempDir)

	if err := unarchive(tmpFile, tempDir); err != nil {
		return fmt.Errorf("unarchive file: %w", err)
	}

	currentExecPath, err := getExecPath()
	if err != nil {
		return fmt.Errorf("get exec path: %w", err)
	}

	appBundlePath := findAppBundlePath(currentExecPath)
	if appBundlePath == "" {
		return fmt.Errorf("application is not running from an .app bundle: %s", currentExecPath)
	}

	newBundlePath, err := findAppBundleInDir(tempDir)
	if err != nil {
		return fmt.Errorf("find new app bundle: %w", err)
	}

	oldBundlePath := generateBackupName(appBundlePath)
	if err := os.Rename(appBundlePath, oldBundlePath); err != nil {
		return fmt.Errorf("rename current app bundle: %w", err)
	}

	rollback := false
	defer func() {
		if rollback {
			log.Printf("restoring old app bundle from: %s", oldBundlePath)
			if err := os.Rename(oldBundlePath, appBundlePath); err != nil {
				log.Printf("failed to restore old app bundle: %v", err)
			}
		} else {
			if err := os.RemoveAll(oldBundlePath); err != nil {
				log.Printf("failed to remove old app bundle backup: %v", err)
			}
		}
	}()

	if err := os.Rename(newBundlePath, appBundlePath); err != nil {
		rollback = true
		return fmt.Errorf("rename new app bundle: %w", err)
	}

	return nil
}

func (su *SelfUpdater) applyUpdateForWindowsOrLinux(tmpFile string) error {
	currentExecPath, err := getExecPath()
	if err != nil {
		return fmt.Errorf("get exec path: %w", err)
	}
	// Stage on the executable's drive so portable installs can be renamed across folders.
	tempDir, err := os.MkdirTemp(filepath.Dir(currentExecPath), ".veilora-update-*")
	if err != nil {
		return fmt.Errorf("create temp unarchive dir: %w", err)
	}
	defer os.RemoveAll(tempDir)

	if err := unarchive(tmpFile, tempDir); err != nil {
		return fmt.Errorf("unzip file: %w", err)
	}

	oldExecPath := generateBackupName(currentExecPath)
	if err := os.Rename(currentExecPath, oldExecPath); err != nil {
		return fmt.Errorf("rename current executable to backup: %w", err)
	}

	rollback := false
	defer func() {
		if rollback {
			log.Printf("Restoring original executable from: %s", oldExecPath)
			if err := os.Rename(oldExecPath, currentExecPath); err != nil {
				log.Printf("Failed to restore original executable: %v", err)
			}
		} else {
			if err := os.Remove(oldExecPath); err != nil {
				if err := hideFile(oldExecPath); err != nil {
					log.Printf("Failed to hide backup executable: %v", err)
				}
			}
		}
	}()

	if err := replaceExecutable(tempDir); err != nil {
		rollback = true
		return fmt.Errorf("replace executable: %w", err)
	}

	return nil
}

func hideFile(path string) error {
	tmpDir := os.TempDir()
	newPath := filepath.Join(tmpDir, filepath.Base(path))
	if err := os.Rename(path, newPath); err != nil {
		return fmt.Errorf("move file to temp storage: %w", err)
	}
	return nil
}

func findAppBundleInDir(dir string) (string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return "", fmt.Errorf("read directory: %w", err)
	}
	for _, entry := range entries {
		if entry.IsDir() && filepath.Ext(entry.Name()) == ".app" {
			return filepath.Join(dir, entry.Name()), nil
		}
	}
	return "", fmt.Errorf("no .app bundle found in directory: %s", dir)
}

func generateBackupName(originalName string) string {
	return fmt.Sprintf("%s.backup-%d", originalName, time.Now().UnixMilli())
}
