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

export const detectProducts = async (base64Image: string): Promise<DetectionResult[]> => {
  const client = getClient();

  const prompt = `You are a shelf product detector. Detect EVERY individual product and EVERY price tag on the main shelf.

Rules:
- One bounding box per product item (do NOT merge identical items)
- Label products with clear name/brand/flavor
- Label price tags as "[Product Name] price tag"
- For each price tag, set 'associated_product' to the matching product name (based on text on tag or closest match)

Restrictions:
- Only main shelf area (between vertical metal bars)
- Ignore items outside main shelf section (far left/right edges)
- Focus on the primary column with most products

Output format: JSON array only, no extra text.
Each object:
{
  "bbox_2d": [x1,y1,x2,y2] normalized 0-1000,
  "label": string,
  "type": "product" | "price_tag",
  "associated_product": string (only for price_tag)
  "associated_price": string (for tags)
}`;

  const response = await client.chat.completions.create({
    model: "qwen3-vl-plus",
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

  // Ensure each detection has the type field based on the label or explicit type
  return detections.map((detection: any) => ({
    ...detection,
    type: detection.type || (detection.label.toLowerCase().includes('price tag') ? 'price_tag' : 'product')
  }));
};

export const getProductDetails = async (base64Image: string, detections: DetectionResult[]): Promise<ProductDetail[]> => {
  const client = getClient();

  // Separate products from price tags
  const products = detections.filter(d => d.type !== 'price_tag');
  const priceTags = detections.filter(d => d.type === 'price_tag');

  // Group products by their label to reduce redundant processing
  const uniqueProductLabels = Array.from(new Set(products.map(d => d.label)));

  // Create detailed location information including associated price tags
  const productDetails = uniqueProductLabels.map(productLabel => {
    const productDetections = products.filter(d => d.label === productLabel);
    const associatedPriceTags = priceTags.filter(pt => pt.associated_product === productLabel || pt.label.includes(productLabel));

    const productInfo = `- ${productLabel} (found at coordinates: [${productDetections[0]?.bbox_2d.join(', ')}])`;

    const priceTagInfo = associatedPriceTags.length > 0
      ? `\n  Associated price tags: ${associatedPriceTags.map(pt => `[${pt.bbox_2d.join(', ')}]`).join(', ')}`
      : '';

    return productInfo + priceTagInfo;
  }).join('\n');

  const prompt = `You are analyzing a shelf image. I have detected products and their associated price tags at specific locations.
    Use the price tag locations to accurately extract pricing information for each product.

    Product and Price Tag Locations:
    ${productDetails}

    CRITICAL PRICE EXTRACTION INSTRUCTIONS:
    - For each product, look specifically at its associated price tag bounding boxes first
    - Price tags contain the most accurate pricing information
    - If no associated price tags, look for prices on the product packaging or nearby labels
    - Prices are typically in formats like "RM 5.60", "$3.50", "5.60", or "RM5.60"
    - Read the price tags carefully - they often have the most accurate pricing

    For EACH unique product type identified above, extract:
    1. Brand (the manufacturer, e.g., "Maggi", "Nestle")
    2. Product Name (the specific variant/flavor, e.g., "Chicken", "Curry")
    3. Any ongoing promotion (e.g., "Buy 1 Get 1". If no promotion is visible, output exactly "None")
    4. Product facing angle (front_facing / side_facing / back_facing)

    Return as a JSON array of objects. Each object should include an "original_label" field matching the product label provided above.
    Only output valid JSON.`;

  const response = await client.chat.completions.create({
    model: "qwen3-vl-plus",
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