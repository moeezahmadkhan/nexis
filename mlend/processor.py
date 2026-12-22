import io
import os
import fitz
import numpy as np
from PIL import Image
from typing import List, Tuple
from pptx import Presentation
from logger import get_logger

logger = get_logger("ocr_processor")


def get_total_pages(tmp_path: str, ext: str) -> int:
    if ext == ".pdf":
        doc = fitz.open(tmp_path)
        pages = len(doc)
        doc.close()
        return pages
    elif ext in (".ppt", ".pptx"):
        prs = Presentation(tmp_path)
        return len(prs.slides)
    else:
        raise ValueError(f"Unsupported file type: {ext}")
    
class DocumentProcessor:
    def __init__(self, engine: str = "easyocr", languages: List[str] = None, ocr: bool = False):
        self.engine = engine.lower()
        self.languages = languages or ["en"]
        self.ocr = ocr
        self.reader = None
        if self.ocr and self.engine == "easyocr":
            try:
                import easyocr
                self.reader = easyocr.Reader(self.languages, gpu=False)
                logger.info("EasyOCR reader initialized")
            except Exception as e:
                logger.warning(f"EasyOCR init failed: {e}; OCR disabled")
                self.ocr = False

    def pdf_to_images(self, pdf_bytes: bytes) -> List[Image.Image]:
        logger.info("Converting PDF to images...")
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        images = [
            Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            for pix in (page.get_pixmap() for page in doc)
        ]
        logger.info(f"Extracted {len(images)} PDF page images.")
        doc.close()
        return images
    
    def ppt_to_images(self, path: str) -> List[Image.Image]:
        logger.info("Converting PPT/PPTX to images for OCR...")
        prs = Presentation(path)
        images = []
        for slide in prs.slides:
            for shape in slide.shapes:
                if hasattr(shape, "image"):
                    img_bytes = shape.image.blob
                    images.append(Image.open(io.BytesIO(img_bytes)))
        logger.info(f"Extracted {len(images)} images from PPT/PPTX.")
        return images
    
    def ppt_to_text(self, path: str, min_slide_chars: int = 200) -> Tuple[str, List[dict]]:
        logger.info("Extracting text from PPTX with per-slide fallback...")

        prs = Presentation(path)
        imgs = self.ppt_to_images(path)
        sections, meta = [], []

        for i, slide in enumerate(prs.slides, start=1):
            header = f"=== Slide {i} of {len(prs.slides)} ===\n"
            lines = []
            for shape in slide.shapes:
                if getattr(shape, "has_text_frame", False):
                    for p in shape.text_frame.paragraphs:
                        if p.text.strip():
                            lines.append(p.text.strip())
            joined = "\n".join(lines).strip()
            if self.ocr or len(joined) < min_slide_chars:
                try:
                    txt = self._ocr_image(imgs[i - 1])
                except:
                    txt = ""
                    logger.warning(f"No image found for slide {i}, skipping OCR.")
                meta.append({"slide": i, "method": "ocr"})
            else:
                txt = joined
                meta.append({"slide": i, "method": "text"})
            sections.append(header + txt + "\n" + ("-" * 20))
        return "\n\n".join(sections).strip(), meta


    def pdf_to_text(self, pdf_bytes: bytes, min_page_chars: int = 200) -> Tuple[str, List[dict]]:
        logger.info("Extracting PDF text with per-page fallback...")
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        pixmaps = [page.get_pixmap() for page in doc]
        sections, meta = [], []
        for i, page in enumerate(doc, start=1):
            header = f"=== Page {i} of {len(doc)} ===\n"
            raw = page.get_text("text").strip()
            if self.ocr or len(raw) < min_page_chars:
                # OCR fallback or forced
                pix = pixmaps[i - 1]
                img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                txt = self._ocr_image(img)
                meta.append({"page": i, "method": "ocr"})
                logger.info(f"Done with page {i} using ocr")
            else:
                txt = raw
                meta.append({"page": i, "method": "text"})
                logger.info(f"Done with page {i} using text")
            sections.append(header + txt + "\n" + ("-" * 20))
            
        doc.close()
        return "\n\n".join(sections).strip(), meta 
    
    def _ocr_image(self, img: Image.Image) -> str:
        if self.engine == "easyocr":
            return "\n".join(self.reader.readtext(np.array(img), detail=0))
        

    def extract(self, file_path: str) -> Tuple[str, List[dict]]:
        """
        Chooses PDF or PPT path handling based on extension and self.ocr flag.
        Returns (full_text, extract_meta).
        """
        ext = os.path.splitext(file_path)[1].lower()
        if ext.lower() == ".pdf":
            with open(file_path, "rb") as f:
                data = f.read()
            return self.pdf_to_text(data)
        if ext in (".ppt", ".pptx"):
            return self.ppt_to_text(file_path)
        raise ValueError(f"Unsupported extension: {ext}")
    
    def pdf_to_text(self, pdf_bytes: bytes, min_page_chars: int = 200) -> Tuple[str, List[dict]]:
        logger.info("Extracting PDF text with per-page fallback...")
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        sections, meta = [], []
        for i, page in enumerate(doc, start=1):
            header = f"=== Page {i} of {len(doc)} ===\n"
            raw = (page.get_text("text") or "").strip()
            if self.ocr and (len(raw) < min_page_chars):
                # Render ONLY this page when needed (no pre-cache list -> lower memory)
                pix = page.get_pixmap()
                from PIL import Image
                img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                txt = self._ocr_image(img)
                meta.append({"page": i, "method": "ocr"})
                logger.info(f"Done with page {i} using ocr")
            else:
                txt = raw
                meta.append({"page": i, "method": "text"})
                logger.info(f"Done with page {i} using text")
            sections.append(header + (txt or "") + "\n" + ("-" * 20))
        doc.close()
        return "\n\n".join(sections).strip(), meta

    def _ocr_image(self, img: Image.Image) -> str:
        if self.reader:
            import numpy as np
            return "\n".join(self.reader.readtext(np.array(img), detail=0))
        return ""

    # OPTIONAL: convenience to get per-page texts as a list (no OCR by default)
    def pdf_to_text_pages(self, pdf_bytes: bytes) -> List[str]:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        out = []
        for page in doc:
            out.append((page.get_text("text") or "").strip())
        doc.close()
        return out

    def ppt_to_text_pages(self, path: str) -> List[str]:
        from pptx import Presentation
        prs = Presentation(path)
        out = []
        for slide in prs.slides:
            lines = []
            for shp in slide.shapes:
                if getattr(shp, "has_text_frame", False):
                    for p in shp.text_frame.paragraphs:
                        if p.text and p.text.strip():
                            lines.append(p.text.strip())
            out.append("\n".join(lines).strip())
        return out