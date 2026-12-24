import type { PreviewFile, PreviewPlugin } from "@open-file-viewer/core";

// PAX records and GNU long names describe the next entry, not extra files.
export async function readTar(buffer: ArrayBuffer) {
  const { unpackTar } = await import("modern-tar");
  const entries = await unpackTar(buffer, { strict: true });
  return entries.map(({ header, data }) => ({
    name: header.name,
    dir: header.type === "directory",
    size: data?.byteLength ?? 0,
    read: async () => data ? data.slice().buffer : new ArrayBuffer(0),
  }));
}

async function readBytes(file: PreviewFile, signal?: AbortSignal) {
  if (typeof file.source !== "string") return file.source instanceof ArrayBuffer ? file.source : file.source.arrayBuffer();
  const response = await fetch(file.source, { signal });
  if (!response.ok) throw new Error(`文件读取失败 (${response.status})`);
  return response.arrayBuffer();
}

export async function withOdsStyles(buffer: ArrayBuffer) {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buffer);
  // SheetJS requires styles.xml even for workbooks with only inline styles.
  if (zip.file("styles.xml") || !zip.file("content.xml")) return buffer;
  zip.file("styles.xml", '<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"/>');
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

export function documentFormats(office: PreviewPlugin): PreviewPlugin {
  return {
    name: "document-formats",
    match: file => file.extension === "rtf" || file.extension === "ods",
    async render(ctx) {
      const bytes = await readBytes(ctx.file, ctx.signal);
      if (ctx.file.extension === "ods") {
        const source = await withOdsStyles(bytes);
        ctx.signal?.throwIfAborted();
        const file = { ...ctx.file, source, url: undefined, blob: undefined, size: source.byteLength };
        return office.render({ ...ctx, file });
      }
      const { stripRtf } = await import("rtf-to-text");
      ctx.signal?.throwIfAborted();
      const body = document.createElement("pre");
      body.className = "m-0 whitespace-pre-wrap break-words p-4 font-sans text-sm leading-6 text-foreground";
      body.textContent = stripRtf(new TextDecoder().decode(bytes)) || "未提取到可展示文本";
      ctx.viewport.append(body);
      return { destroy: () => body.remove() };
    },
  };
}
