package main

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf16"

	"github.com/HugoSmits86/nativewebp"
	"github.com/srwiley/oksvg"
	"github.com/srwiley/rasterx"
	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
	"math"
)

func embeddedCatalog[T any](name string) T {
	raw, err := schemas.ReadFile("schema/" + name + ".json")
	var result T
	if err != nil {
		panic(err)
	}
	if err = json.Unmarshal(raw, &result); err != nil {
		panic(err)
	}
	return result
}

var pictographs = embeddedCatalog[[][2]rune]("pictographs")
var presetImages = embeddedCatalog[[]string]("skillhub-preset-icons")
var defaultCategories = embeddedCatalog[map[string]map[string]string]("hub-category-names")
var iconFilename = regexp.MustCompile("(?i)^(?:(?:assets|avatars)/)?(?:icon|avatar|expert|logo)[.](?:png|webp|jpe?g|gif|svg)$")

func emojiImage(text string) string {
	runes := []rune(text)
	if len(runes) == 0 || len(runes) > 13 {
		return ""
	}
	for i, r := range runes {
		if i > 0 && (r >= 0x1f3fb && r <= 0x1f3ff || r == 0xfe0f || r == 0x200d) {
			continue
		}
		if !slices.ContainsFunc(pictographs, func(pair [2]rune) bool { return pair[0] <= r && r <= pair[1] }) {
			return ""
		}
	}
	return "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="32" y="46" text-anchor="middle" font-size="43">`+text+`</text></svg>`))
}
func presetIcon(slug string) string {
	var hash int64
	for _, c := range utf16.Encode([]rune(strings.TrimSpace(slug))) {
		hash = int64(c) + int64(int32(hash)<<5) - hash
	}
	if hash < 0 {
		hash = -hash
	}
	return "data:image/webp;base64," + presetImages[hash%int64(len(presetImages))]
}

const iconLimit = 2 << 20

func imageThumbnail(data []byte) string {
	if len(data) > iconLimit {
		return ""
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil && bytes.HasPrefix(bytes.TrimSpace(data), []byte("<")) {
		icon, err := oksvg.ReadIconStream(bytes.NewReader(data))
		if err != nil {
			return ""
		}
		width, height := icon.ViewBox.W, icon.ViewBox.H
		if !(width > 0 && height > 0 && width*height <= 16000000) {
			return ""
		}
		scale := min(1, 96/max(width, height))
		w, h := max(1, int(math.Round(width*scale))), max(1, int(math.Round(height*scale)))
		img := image.NewRGBA(image.Rect(0, 0, w, h))
		icon.SetTarget(0, 0, float64(w), float64(h))
		icon.Draw(rasterx.NewDasher(w, h, rasterx.NewScannerGV(w, h, img, img.Bounds())), 1)
		return webpImage(img)
	}
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || int64(cfg.Width)*int64(cfg.Height) > 16000000 {
		return ""
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return ""
	}
	longest := max(96, cfg.Width, cfg.Height)
	thumb := image.NewNRGBA(image.Rect(0, 0, max(1, (cfg.Width*96+longest/2)/longest), max(1, (cfg.Height*96+longest/2)/longest)))
	draw.CatmullRom.Scale(thumb, thumb.Bounds(), img, img.Bounds(), draw.Src, nil)
	return webpImage(thumb)
}
func webpImage(thumb image.Image) string {
	var output bytes.Buffer
	if nativewebp.Encode(&output, thumb, nil) != nil {
		return ""
	}
	return "data:image/webp;base64," + base64.StdEncoding.EncodeToString(output.Bytes())
}

var iconClient = http.Client{Timeout: 3500 * time.Millisecond, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func hubImage(kind, source string) string {
	if source == "" {
		return ""
	}
	if v := emojiImage(source); v != "" {
		return v
	}
	base, _ := url.Parse(hubBase(kind) + "/")
	if !strings.HasPrefix(source, "//") {
		source = strings.TrimPrefix(source, "/")
	}
	uri, err := base.Parse(source)
	if err != nil || uri.User != nil {
		return ""
	}
	origin := uri.Scheme + "://" + uri.Host
	if origin != base.Scheme+"://"+base.Host && origin != "https://cloudcache.tencent-cloud.com" && !(kind == "skill" && origin == "https://skillhub-1388575217.cos.accelerate.myqcloud.com" && strings.HasPrefix(uri.Path, "/skill-icons/uploads/")) {
		return ""
	}
	res, err := iconClient.Get(uri.String())
	if err != nil {
		return ""
	}
	defer res.Body.Close()
	if res.StatusCode != 200 || res.ContentLength > iconLimit {
		return ""
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, iconLimit+1))
	if err != nil {
		return ""
	}
	return imageThumbnail(data)
}
func resourceIcon(dir string, item settingObject, files map[string]*zip.File) string {
	path := resourcePackagePath(dir, item)
	source := asText(item["icon"])
	kind := asText(item["kind"])
	origin := section(item, "metadata")["source"]
	remote := origin == "skillhub" || origin == "experthub"
	fallback := func(v string) string {
		if v == "" && kind == "skill" && origin == "skillhub" {
			return presetIcon(asText(item["slug"]))
		}
		return v
	}
	if path == "" {
		return fallback("")
	}
	var cache struct {
		Source string `json:"source"`
		Image  string `json:"image"`
	}
	if raw, err := os.ReadFile(path + ".thumbnail"); err == nil && json.Unmarshal(raw, &cache) == nil && cache.Source == source {
		return fallback(cache.Image)
	}
	if files == nil {
		data, err := os.ReadFile(path)
		if err != nil {
			return fallback("")
		}
		files, err = packageEntries(data, kind)
		if err != nil {
			return fallback("")
		}
	}
	meta := settingObject{}
	if f := files["_moss_meta.json"]; f != nil {
		if b, err := zipContents(f, iconLimit); err == nil {
			_ = json.Unmarshal(b, &meta)
		}
	}
	src := firstText(source, meta["icon"], meta["avatar"], meta["emoji"])
	file := files[strings.TrimPrefix(src, "./")]
	if file == nil {
		for name, f := range files {
			if iconFilename.MatchString(name) && (file == nil || f.Name < file.Name) {
				file = f
			}
		}
	}
	img := ""
	if file != nil {
		if b, err := zipContents(file, iconLimit); err == nil {
			img = imageThumbnail(b)
		}
	}
	if img == "" {
		img = firstText(emojiImage(src), emojiImage(asText(meta["emoji"])))
	}
	if img == "" && remote {
		img = hubImage(kind, src)
	}
	if img != "" || src == "" || !remote {
		cache.Source = source
		cache.Image = img
		_ = writeAtomicJSON(path+".thumbnail", cache)
	}
	return fallback(img)
}
