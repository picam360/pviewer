const base_path = new URL('.', import.meta.url).href;
const ZXingWASM = await import(
  base_path + "../../lib/zxing-wasm/es/reader/index.js"
);

ZXingWASM.setZXingModuleOverrides({
    locateFile: (path, prefix) => {
        if (path.endsWith(".wasm")) {
            return "/lib/zxing-wasm/reader/zxing_reader.wasm";
        }
        return prefix + path;
    }
});

let readerOptions = {
    tryHarder: true,
    formats: ["QRCode", "EAN-13", "Code128"] // 必要なフォーマットに絞るとさらに軽くなります
};

let offscreen = null;
let offscreenCtx = null;

self.addEventListener("message", async (event) => {
    const { type, payload } = event.data;
    if (type !== "decode") return;

    const { bitmap, maxWidth = 640 } = payload;

    try {
        //const scale = Math.min(1, maxWidth / bitmap.width);
        const scale = 1.0;
        const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
        const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

        if (!offscreen) {
            offscreen = new OffscreenCanvas(targetWidth, targetHeight);
            offscreenCtx = offscreen.getContext("2d", { willReadFrequently: true });
        } else if (offscreen.width !== targetWidth || offscreen.height !== targetHeight) {
            offscreen.width = targetWidth;
            offscreen.height = targetHeight;
        }

        offscreenCtx.clearRect(0, 0, targetWidth, targetHeight);
        offscreenCtx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

        const imageData = offscreenCtx.getImageData(0, 0, targetWidth, targetHeight);
        const results = await ZXingWASM.readBarcodes(imageData, readerOptions);

        if (results && results.length > 0) {
            self.postMessage({
                type: "result",
                results,
                imageData: {
                    width: imageData.width,
                    height: imageData.height,
                }
            });
        } else {
            self.postMessage({ type: "empty" });
        }
    } catch (err) {
        self.postMessage({ type: "error", message: err?.message ?? String(err) });
    } finally {
        // Worker 側で不要になったら必ず解放する
        if (bitmap && typeof bitmap.close === "function") {
            bitmap.close();
        }
    }
});