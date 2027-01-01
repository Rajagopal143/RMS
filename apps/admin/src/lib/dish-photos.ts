import amburChickenBiryani from "../assets/dishes/ambur-chicken-biryani.webp";
import chicken65 from "../assets/dishes/chicken-65.webp";
import chickenFriedRice from "../assets/dishes/chicken-fried-rice.webp";
import chickenLollipop from "../assets/dishes/chicken-lollipop.webp";
import chilliChicken from "../assets/dishes/chilli-chicken.webp";
import hyderabadiChickenBiryani from "../assets/dishes/hyderabadi-chicken-biryani.webp";
import muttonBiryani from "../assets/dishes/mutton-biryani.webp";
import parotta from "../assets/dishes/parotta.webp";
import pepperChicken from "../assets/dishes/pepper-chicken.webp";

export interface DishPhoto {
  src: string;
  /** Shown where the photo is managed. The CC BY-SA licences require it; see assets/dishes/CREDITS.md. */
  credit: string;
}

/**
 * Photos that ship with the app, so they load with no internet and inside the desktop app.
 * They are matched to a food by its name: the menu has no photo field.
 */
const PHOTOS: Record<string, DishPhoto> = {
  "hyderabadi chicken biryani": { src: hyderabadiChickenBiryani, credit: "Kunal Lakhotia, Pexels" },
  "chicken lollipop": { src: chickenLollipop, credit: "Kunal Lakhotia, Pexels" },
  "chicken fried rice": { src: chickenFriedRice, credit: "undo-kim, Pexels" },
  "chilli chicken": { src: chilliChicken, credit: "Kunal Lakhotia, Pexels" },
  "chicken 65": { src: chicken65, credit: "Amiyashrivastava, CC BY-SA 3.0, cropped" },
  parotta: { src: parotta, credit: "jahratreza, Pexels" },
  "pepper chicken": { src: pepperChicken, credit: "Vis M, CC BY-SA 4.0, cropped" },
  "mutton biryani": { src: muttonBiryani, credit: "DeepanjanGhosh, CC BY-SA 4.0, cropped" },
  "ambur chicken biryani": { src: amburChickenBiryani, credit: "saveurssecretes, Pexels" },
};

/** Common spellings of the same word, so "Chicken Briyani" and "Porotta" still find their photo. */
const SPELLINGS: [RegExp, string][] = [
  [/\b(biriyani|briyani|biriani|biryanis?)\b/g, "biryani"],
  [/\b(hyderabad|hydrabadi?|hydrabath|hyderabadhi)\b/g, "hyderabadi"],
  [/\b(porotta|parota|barotta|parottas)\b/g, "parotta"],
  [/\b(chilly|chili|chilies)\b/g, "chilli"],
];

/** The photo for a food, or null if the library has none for that name. */
export function dishPhoto(name: string): DishPhoto | null {
  let key = name.toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  for (const [pattern, word] of SPELLINGS) key = key.replace(pattern, word);
  return Object.hasOwn(PHOTOS, key) ? PHOTOS[key]! : null;
}
