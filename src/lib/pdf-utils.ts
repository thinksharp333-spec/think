import * as pdfjs from "pdfjs-dist";

if (typeof window !== "undefined") {
    // Must match the installed pdfjs-dist version.
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
}

export async function generateCoverFromPdf(
    pdfBlob: Blob,
    quality = 0.85
): Promise<Blob | null> {
    try {
        if (!pdfBlob || pdfBlob.size === 0) {
            throw new Error("The PDF file is empty.");
        }

        const arrayBuffer = await pdfBlob.arrayBuffer();

        const pdf = await pdfjs.getDocument({
            data: new Uint8Array(arrayBuffer),
        }).promise;

        if (pdf.numPages < 1) {
            throw new Error("The PDF does not contain any pages.");
        }

        const page = await pdf.getPage(1);
        const viewport = page.getViewport({ scale: 1.5 });

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");

        if (!context) {
            throw new Error("Could not create a canvas context.");
        }

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);

        await page.render({
            canvasContext: context,
            viewport,
        }).promise;

        const coverBlob = await new Promise<Blob | null>((resolve) => {
            canvas.toBlob(
                (blob) => resolve(blob),
                "image/jpeg",
                quality
            );
        });

        if (!coverBlob || coverBlob.size === 0) {
            throw new Error("Could not convert the PDF page into an image.");
        }

        console.log("[PDF Cover] Generated successfully:", {
            size: coverBlob.size,
            type: coverBlob.type,
        });

        return coverBlob;
    } catch (error) {
        console.error("[PDF Cover] Generation failed:", error);
        return null;
    }
}