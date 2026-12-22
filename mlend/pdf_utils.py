import io
import os
import fitz
import base64

def get_pdf_content(pdf_path):
    with open(pdf_path, "rb") as pdf_file:
        pdf_content = pdf_file.read()
        return pdf_content

def convert_pdf_to_base64_images(pdf_content, save_images=False):
    """
    Convert PDF pages to base64-encoded images.
    Optionally save each image in /images folder if save_images is True.
    Returns a list of base64-encoded image data URLs.
    """
    # If saving images is enabled, ensure the /images directory exists
    if save_images:
        os.makedirs("images", exist_ok=True)

    pdf_document = fitz.open(stream=pdf_content, filetype="pdf")
    base64_images = []

    for page_num in range(len(pdf_document)):
        page = pdf_document.load_page(page_num)
        pix = page.get_pixmap()
        image_format = "png"
        
        # Save the image to /images folder only if save_images is True
        if save_images:
            image_filename = f"images/page_{page_num + 1}.{image_format}"
            pix.save(image_filename)
        
        # Convert image to base64
        image_bytes = pix.tobytes("png")
        base64_image = base64.b64encode(image_bytes).decode('utf-8')
        data_url = f"data:image/{image_format};base64,{base64_image}"
        base64_images.append(data_url)

    pdf_document.close()

    return base64_images
