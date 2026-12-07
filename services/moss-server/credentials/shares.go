package credentials

import "encoding/json"

const shareIdentity = "moss-cloud-shares"

type shareEnvelope struct {
	Header header   `json:"header"`
	Value  envelope `json:"value"`
}
type ShareSecret struct {
	Token      string  `json:"token"`
	AccessCode *string `json:"accessCode"`
}

func (s Store) SealShare(id string, secret ShareSecret) (string, error) {
	key, err := s.masterKey(nil, shareIdentity, "share")
	if err != nil {
		return "", err
	}
	h := newHeader(key, shareIdentity)
	cipher, err := fieldCipher(key, h, shareIdentity, "share")
	if err != nil {
		return "", err
	}
	raw, err := json.Marshal(secret)
	if err != nil {
		return "", err
	}
	sealed, err := json.Marshal(shareEnvelope{h, seal(cipher, string(raw), StringArray(shareIdentity, "share", id))})
	return string(sealed), err
}
func (s Store) OpenShare(id, text string) (ShareSecret, error) {
	var doc shareEnvelope
	var result ShareSecret
	if err := json.Unmarshal([]byte(text), &doc); err != nil {
		return result, err
	}
	key, err := s.masterKey(&doc.Header, shareIdentity, "share")
	if err != nil {
		return result, err
	}
	cipher, err := fieldCipher(key, doc.Header, shareIdentity, "share")
	if err != nil {
		return result, err
	}
	value, err := openField(cipher, doc.Value, StringArray(shareIdentity, "share", id))
	if err != nil {
		return result, err
	}
	err = json.Unmarshal([]byte(value), &result)
	return result, err
}
