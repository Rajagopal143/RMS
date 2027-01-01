import type { MenuItem, Order, OrderItem, Restaurant } from "@workspace/shared";

/** The website's demo restaurant: the same menu, cooks and tables the demo database is seeded with. */
export const RESTAURANT: Pick<Restaurant, "name" | "address" | "phone" | "gstin"> = {
  name: "Spice Route Kitchen",
  address: "12 MG Road, Chennai",
  phone: "98765 43210",
  gstin: "33ABCDE1234F1Z5",
};

export const STATIONS = [
  { id: 1, name: "Rice & Noodles", cook: "Wei", color: "#eb6834" },
  { id: 2, name: "Tandoor", cook: "Ravi", color: "#eda100" },
  { id: 3, name: "Drinks", cook: "Meena", color: "#4b94ec" },
] as const;

export type Food = Pick<MenuItem, "id" | "name" | "price" | "isVeg"> & { categoryId: number };

export const MENU: Food[] = [
  { id: 1, categoryId: 1, name: "Hakka Noodles", price: 19000, isVeg: true },
  { id: 2, categoryId: 1, name: "Chicken Fried Rice", price: 22000, isVeg: false },
  { id: 3, categoryId: 2, name: "Paneer Tikka", price: 26000, isVeg: true },
  { id: 4, categoryId: 2, name: "Butter Naan", price: 6000, isVeg: true },
  { id: 5, categoryId: 3, name: "Fresh Lime Soda", price: 9000, isVeg: true },
  { id: 6, categoryId: 3, name: "Masala Chaas", price: 7000, isVeg: true },
];

export const FIRST_ORDER_NO = 7141;

export function makeItem(food: Food, qty: number, id: number, round = 1): OrderItem {
  return {
    id,
    orderId: 1,
    menuItemId: food.id,
    categoryId: food.categoryId,
    name: food.name,
    price: food.price,
    qty,
    notes: null,
    status: "pending",
    round,
    startedAt: null,
    doneAt: null,
    servedAt: null,
  };
}

/** A dine-in order for table T5, in the shape the real receipts are printed from. */
export function makeOrder(orderNo: number, items: OrderItem[], extra: Partial<Order> = {}): Order {
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  return {
    id: 1,
    orderNo,
    type: "dine_in",
    status: "placed",
    tableId: 5,
    tableNo: "T5",
    customerName: null,
    customerPhone: null,
    customerAddress: null,
    notes: null,
    subtotal,
    tax: 0,
    discount: 0,
    total: subtotal,
    paymentMode: null,
    createdAt: new Date().toISOString(),
    completedAt: null,
    items,
    ...extra,
  };
}

/** What prints before the visitor has settled a bill of their own. */
export const SAMPLE = makeOrder(7140, [makeItem(MENU[0]!, 2, 1), makeItem(MENU[2]!, 1, 2), makeItem(MENU[3]!, 4, 3), makeItem(MENU[4]!, 2, 4)], { paymentMode: "upi", status: "completed" });
