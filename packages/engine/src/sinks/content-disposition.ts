/** The `Content-Disposition` of a download named `name`: an attachment, its name in UTF-8. */
export function contentDisposition(name: string): string {
	// The characters `encodeURIComponent` leaves that `filename*` doesn't allow (RFC 8187).
	const encoded = encodeURIComponent(name).replace(
		/['()*]/g,
		(char) => `%${char.charCodeAt(0).toString(16)}`
	);

	return `attachment; filename*=UTF-8''${encoded}`;
}
