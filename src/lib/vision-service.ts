"use client";

import OpenAI from 'openai';

// Vite requires the VITE_ALIBABA_API_KEY environment variable
const API_KEY = import.meta.env.VITE_ALIBABA_API_KEY;
const BASE_URL = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";

const getClient = () => {
  if (!API_KEY) {
    throw new Error("VITE_ALIBABA_API_KEY is missing in your .env file. Please add it with the VITE_ prefix.");
  }

  return new OpenAI({
    apiKey: API_KEY,
    baseURL: BASE_URL,
    dangerouslyAllowBrowser: true
  });
};

export interface DetectionResult {
  bbox_2d: [number, number, number, number];
  label: string;
  type?: 'product' | 'price_tag';
  associated_product?: string;
  associated_price?: string;
}

export interface ProductDetail {
  product_name: string;
  brand: string;
  price: string;
  promotion: string;
  facing_angle: string;
  original_label?: string;
}

export const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const base64String = (reader.result as string).split(',')[1];
      resolve(base64String);
    };
    reader.onerror = (error) => reject(error);
  });
};

/**
 * Resizes an image if it exceeds the maximum dimension while maintaining aspect ratio.
 * Returns a base64 string without the data URL prefix.
 */
export const resizeImage = (file: File, maxDimension: number = 1600): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxDimension) {
            height *= maxDimension / width;
            width = maxDimension;
          }
        } else {
          if (height > maxDimension) {
            width *= maxDimension / height;
            height = maxDimension;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error("Could not get canvas context"));
          return;
        }
        
        ctx.drawImage(img, 0, 0, width, height);
        
        // Use a slightly lower quality to reduce payload size further
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve(dataUrl.split(',')[1]);
      };
      img.onerror = reject;
    };
    reader.onerror = reject;
  });
};

export const detectProducts = async (base64Image: string): Promise<DetectionResult[]> => {
  const client = getClient();

  const prompt = `You are a shelf product detector. Detect EVERY individual product and EVERY price tag on the main shelf.

Rules:
- One bounding box per product item (do NOT merge identical items)
- Label products with their specific name ONLY if it is clearly legible.
- If the product name is blurry, obscured, or not clearly visible, label it simply as "unknown".
- DO NOT GUESS product names. If you are not 100% sure, use "unknown".
- Label price tags as "[Product Name] price tag" (use "unknown price tag" if name is unclear).
- For each price tag, set 'associated_product' to the matching product label.

CRITICAL PRICE TAG INSTRUCTIONS:
- Detect price tags on the shelf rack AND price stickers directly on products.
- ONLY extract prices that start with "RM" (e.g., "RM 5.60").
- STRICTLY IGNORE volume or size labels like "5L", "15L", "500ml" - these are NOT prices.

Restrictions:
- Only main shelf area (between vertical metal bars)
- Focus on the primary column with most products.

Output format: JSON array only.
Each object:
{
  "bbox_2d": [x1,y1,x2,y2] normalized 0-1000,
  "label": string,
  "type": "product" | "price_tag",
  "associated_product": string,
  "associated_price": string (e.g. "RM 5.60")
}`;

  const response = await client.chat.completions.create({
    model: "qwen3-vl-flash",
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          {
            type: "image_url",
            image_url: { url: `data:image/jpeg;base64,${base64Image}` }
          }
        ]
      }
    ]
  });

  const content = response.choices[0].message.content || "[]";
  const jsonMatch = content.match(/\[.*\]/s);
  const detections = jsonMatch ? JSON.parse(jsonMatch[0]) : [];

  return detections.map((detection: any) => ({
    ...detection,
    type: detection.type || (detection.label.toLowerCase().includes('price tag') ? 'price_tag' : 'product')
  }));
};

export const getProductDetails = async (base64Image: string, detections: DetectionResult[]): Promise<ProductDetail[]> => {
  const client = getClient();

  const products = detections.filter(d => d.type !== 'price_tag');
  const priceTags = detections.filter(d => d.type === 'price_tag');
  const uniqueProductLabels = Array.from(new Set(products.map(d => d.label)));

  const productDetails = uniqueProductLabels.map(productLabel => {
    const productDetections = products.filter(d => d.label === productLabel);
    const associatedPriceTags = priceTags.filter(pt => pt.associated_product === productLabel || pt.label.includes(productLabel));

    const productInfo = `- ${productLabel} (found at coordinates: [${productDetections[0]?.bbox_2d.join(', ')}])`;
    const priceTagInfo = associatedPriceTags.length > 0
      ? `\n  Associated price tags: ${associatedPriceTags.map(pt => `[${pt.bbox_2d.join(', ')}]`).join(', ')}`
      : '';

    return productInfo + priceTagInfo;
  }).join('\n');

  const prompt = `You are analyzing a shelf image. I have detected products at specific locations.
    Some products are labeled generically as "unknown" because their names weren't clear in the first pass.
    Look closely at the coordinates provided to identify the specific brand and variant.

    Product and Price Tag Locations:
    ${productDetails}

    CRITICAL INSTRUCTIONS:
    - For each item, identify the Brand and Product Name accurately.
    - If you still cannot identify the product, keep the brand as "unknown".
    - ONLY extract prices starting with "RM". Ignore volume labels like "5L".
    - If no "RM" price is found, output "-".
    - For promotions, if none visible, output "None".

    Return as a JSON array of objects. Each object must include "original_label" matching the label provided above.
    Only output valid JSON.`;

  const response = await client.chat.completions.create({
    model: "qwen3-vl-flash",
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          {
            type: "image_url",
            image_url: { url: `data:image/jpeg;base64,${base64Image}` }
          }
        ]
      }
    ]
  });

  const content = response.choices[0].message.content || "[]";
  const jsonMatch = content.match(/\[.*\]/s);
  return jsonMatch ? JSON.parse(jsonMatch[0]) : [];
};