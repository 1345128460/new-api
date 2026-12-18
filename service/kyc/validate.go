package kyc

import (
	"regexp"
	"unicode"
)

// Manual verification entries (admin-entered identity data) must pass these
// checks before the values are encrypted and stored; the provider flow gets
// the same guarantees from the authority database instead.

var chinaIDNumberPattern = regexp.MustCompile(`^[1-9]\d{5}(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{3}[\dXx]$`)

// chinaIDWeights are the ISO 7064 MOD 11-2 weights for the first 17 digits.
var chinaIDWeights = [17]int{7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2}

// chinaIDCheckCodes maps sum%11 to the expected check character.
const chinaIDCheckCodes = "10X98765432"

// ValidateChinaIDNumber reports whether v is a structurally valid 18-digit
// mainland China resident ID number, including the MOD 11-2 check digit.
func ValidateChinaIDNumber(v string) bool {
	if !chinaIDNumberPattern.MatchString(v) {
		return false
	}
	sum := 0
	for i := range 17 {
		sum += int(v[i]-'0') * chinaIDWeights[i]
	}
	expected := chinaIDCheckCodes[sum%11]
	return upperChar(v[17]) == expected
}

func upperChar(c byte) byte {
	return byte(unicode.ToUpper(rune(c)))
}

// usccCharset is the base-31 alphabet of the unified social credit code
// (letters I, O, S, V, Z are excluded).
const usccCharset = "0123456789ABCDEFGHJKLMNPQRTUWXY"

// usccWeights are the MOD 31-3 weights for the first 17 characters.
var usccWeights = [17]int{1, 3, 9, 27, 19, 26, 17, 1, 7, 1, 3, 9, 27, 19, 26, 17, 1}

// ValidateUnifiedSocialCreditCode reports whether v is a structurally valid
// 18-character unified social credit code, including the MOD 31-3 check
// character. Lowercase letters are normalized to uppercase first.
func ValidateUnifiedSocialCreditCode(v string) bool {
	if len(v) != 18 {
		return false
	}
	sum := 0
	check := -1
	for i := range 18 {
		idx := indexInCharset(usccCharset, upperChar(v[i]))
		if idx < 0 {
			return false
		}
		if i < 17 {
			sum += idx * usccWeights[i]
		} else {
			check = idx
		}
	}
	return check == (31-sum%31)%31
}

func indexInCharset(charset string, c byte) int {
	for i := range len(charset) {
		if charset[i] == c {
			return i
		}
	}
	return -1
}
