import bakery from "./assets/photos/bakery.webp";
import cafe from "./assets/photos/cafe.webp";
import cloudKitchen from "./assets/photos/cloud-kitchen.webp";
import fineDining from "./assets/photos/fine-dining.webp";
import foodCourt from "./assets/photos/food-court.webp";
import multiOutlet from "./assets/photos/multi-outlet.webp";
import quickService from "./assets/photos/quick-service.webp";

export const SOLUTIONS = [
  { id: "fine-dining", name: "Fine dining", hint: "Rounds, tables and timing", text: "Add each round to the same bill, keep cooks in step, and settle when the last plate is cleared.", photo: fineDining, alt: "A bright dining room with a chandelier and white tablecloths" },
  { id: "cafe", name: "Cafes", hint: "Quick bills, open tabs", text: "A short menu, fast counter bills, and an open table for the guests who stay.", photo: cafe, alt: "A light, plant-filled cafe with a tiled counter" },
  { id: "quick-service", name: "Quick service", hint: "Order number to handover", text: "Bill at the counter, cook by order number and hand over a checked bag.", photo: quickService, alt: "A server handing a burger across the counter" },
  { id: "cloud-kitchen", name: "Cloud kitchens", hint: "Delivery orders, packed right", text: "Enter delivery orders with name, phone and address. Packing starts when every cook is done.", photo: cloudKitchen, alt: "Gloved cooks filling takeaway containers" },
  { id: "bakery", name: "Bakeries", hint: "Takeaway in a few taps", text: "Takeaway bills in a few taps, and sold-out items switched off as the shelf empties.", photo: bakery, alt: "Breads and pastries in a bakery window" },
  { id: "food-court", name: "Food courts", hint: "A screen for each kitchen", text: "Takeaway orders by number, with a printer or a screen for each kitchen.", photo: foodCourt, alt: "Long wooden tables in an open food hall" },
  { id: "multi-outlet", name: "Multi-outlet", hint: "Each outlet set up its own way", text: "Each outlet runs as its own restaurant, with its own menu, staff, printers and reports.", photo: multiOutlet, alt: "A white restaurant building with a terrace" },
] as const;
export type SolutionId = (typeof SOLUTIONS)[number]["id"];
