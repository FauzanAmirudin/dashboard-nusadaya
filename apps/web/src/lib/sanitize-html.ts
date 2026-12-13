import DOMPurify from "dompurify";

const ALLOWED_TAGS =
	"p br strong b em i u s strike ul ol li blockquote h1 h2 h3 h4 h5 h6 code pre hr a span div".split(
		" ",
	);

/**
 * Saring HTML dari editor teks sebelum ditampilkan dengan
 * `dangerouslySetInnerHTML`. Hanya format teks yang dipertahankan; skrip,
 * gambar, dan atribut lain dibuang. Di server (tanpa DOM) hasilnya kosong.
 */
export function sanitizeHtml(html: string | null | undefined): string {
	if (!html || typeof window === "undefined" || !DOMPurify.isSupported) {
		return "";
	}
	return DOMPurify.sanitize(html, {
		ALLOWED_TAGS,
		ALLOWED_ATTR: ["href", "target", "rel"],
		ALLOWED_URI_REGEXP: /^https?:\/\//i,
	});
}
