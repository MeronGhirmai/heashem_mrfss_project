// First-run content only. After that everything here is edited at /admin.

// Estimates, not the client's prices. Based on 400 g jars at about UGX 8,300 to 13,000 on Jumia Uganda (December 2026).
// The live site does not show or sell at these until someone ticks "Confirmed" in /admin.
export const PLACEHOLDERS = {
  plain: { contents: 'Peanuts', prices: { '250 g': 8000, '500 g': 15000 } },
  chunky: { contents: 'Peanuts, Crunchy peanut pieces', prices: { '250 g': 8000, '500 g': 15000 } },
  'sesame-peanut': { contents: 'Peanuts, Sesame', prices: { '250 g': 9000, '500 g': 17000 } },
  spicy: { contents: 'Peanuts, Chili, Ginger', prices: { '250 g': 9000, '500 g': 17000 } },
  'plain-sesame': { contents: 'Sesame, Peanuts', prices: { '250 g': 10000, '500 g': 19000 } },
};
const products = [
  ['plain', 'Plain', 'Made from peanuts, for people who prefer the classic peanut taste.',
    'Bread, porridge, smoothies, or as the base for a groundnut sauce.', 'Contains peanuts.', '#1d4a9e', '#ffffff', 1],
  ['chunky', 'Chunky', 'Peanut butter with crunchy peanut pieces.',
    'Sandwiches and toast with banana, on top of porridge, or straight off the spoon.', 'Contains peanuts.', '#1f4260', '#ffffff', 1],
  ['sesame-peanut', 'Sesame Peanut', 'A combination of peanuts and sesame.',
    'Bread and chapati, stirred into porridge, or with sweet potato.', 'Contains peanuts and sesame.', '#ef8927', '#1b1512', 1],
  ['spicy', 'Spicy', 'Peanuts combined with chili and ginger.',
    'Dipping roasted maize, cassava or chapati, and in sauces and marinades.', 'Contains peanuts.', '#cf2451', '#ffffff', 1],
  // Not orderable: the label says "Nut Free" but the client's brief says it contains peanuts.
  ['plain-sesame', 'Plain Sesame', 'A peanut and sesame spread.', '', 'Contains peanuts and sesame.', '#732e40', '#ffffff', 0],
];

const recipes = [
  ['peanut-butter-banana-toast', 'Peanut butter and banana toast', 'The quick breakfast. Good on fresh bread too, if you do not want to toast it.', 'plain,chunky', '5 minutes', '2',
    '4 slices of bread\n4 tablespoons Hashem’s Plain or Chunky\n2 ripe bananas',
    'Toast the bread, or leave it soft.\nSpread one tablespoon of peanut butter on each slice, right to the edges.\nPeel and slice the bananas. Lay the slices on top.\nEat while the toast is warm.'],
  ['peanut-butter-porridge', 'Peanut butter porridge', 'A spoonful stirred in at the end makes millet or maize porridge thick and nutty.', 'plain,sesame-peanut', '20 minutes', '4',
    '1 cup millet or maize flour\n1 cup cold water, for mixing\n5 cups water, for boiling\n4 tablespoons Hashem’s Plain or Sesame Peanut\nSugar, to taste',
    'Mix the flour with the cold water until there are no lumps.\nBring the other 5 cups of water to the boil.\nPour in the flour mixture slowly, stirring all the time.\nLower the heat. Cook for about 15 minutes, stirring often, until it is smooth and no longer tastes of raw flour. Add a little water if it gets too thick.\nTake it off the heat. Stir in the peanut butter until it melts through.\nAdd sugar to taste.'],
  ['banana-peanut-smoothie', 'Banana and peanut smoothie', 'Thick, cold and ready in the time it takes to find the blender lid.', 'plain', '5 minutes', '2',
    '2 ripe bananas\n2 tablespoons Hashem’s Plain\n2 cups cold milk\nA few ice cubes, if you have them',
    'Peel the bananas and break them into the blender.\nAdd the peanut butter, milk and ice.\nBlend until smooth.\nPour into two glasses. Add a little more milk if it is too thick.'],
  ['quick-groundnut-sauce', 'Quick groundnut sauce', 'For matooke, sweet potato or cassava, when there is no time to pound groundnuts.', 'plain,spicy', '25 minutes', '4',
    '1 tablespoon cooking oil\n1 onion, chopped\n2 ripe tomatoes, chopped\n6 tablespoons Hashem’s Plain or Spicy\n2 cups warm water\nSalt, to taste',
    'Heat the oil in a pan. Fry the onion until soft.\nAdd the tomatoes. Cook until they break down.\nIn a bowl, stir the peanut butter into the warm water, a little water at a time, until smooth.\nPour it into the pan and stir well.\nSimmer on low heat for 10 to 15 minutes. Stir often, because it catches on the bottom.\nAdd salt to taste. Serve over matooke, sweet potato or cassava.'],
  ['spicy-peanut-dip', 'Spicy peanut dip', 'The chili and ginger are already in the jar, so there is very little left to do.', 'spicy', '5 minutes', '4',
    '6 tablespoons Hashem’s Spicy\n4 tablespoons warm water\n1 tablespoon lemon juice\nSalt, to taste',
    'Put the peanut butter in a bowl.\nAdd the warm water one spoon at a time, stirring until you have a smooth dip.\nStir in the lemon juice. Taste, then add salt if it needs it.\nServe with roasted maize, boiled or fried cassava, or pieces of chapati.'],
  ['chapati-roll', 'Peanut butter chapati roll', 'Easy to pack and easy to hold. Check your school’s rules on peanuts before packing it.', 'chunky', '5 minutes', '2',
    '2 chapatis, cooked and cooled\n4 tablespoons Hashem’s Chunky\n1 banana',
    'Lay the chapatis flat. Spread two tablespoons of peanut butter over each one.\nPeel the banana and cut it in half lengthways. Lay one half along the edge of each chapati.\nRoll up tightly.\nCut in half and wrap for the lunch box.'],
];

const pages = [
  ['delivery', 'Delivery', `After you order, we contact you on the phone number you gave us. We confirm your order, the delivery fee and the day before anything is sent.

## Delivery fee
We agree the delivery fee with you before you pay. It depends on where you are.

## When your order arrives
- Make sure someone is there to receive it, or tell us where to leave it.
- Check the jars before the rider leaves. If something is broken or wrong, tell us straight away.

## Changing your order
Contact us as soon as you can. We can change the order or the address until it has been sent.`],
  ['returns', 'Returns and refunds', `If something is wrong with your order, we want to know.

## Damaged, faulty or wrong items
Contact us as soon as you notice, with your order number and a photo if you can. We will replace the item or refund you.

## Changed your mind
Because this is food, we cannot take back jars that have been opened. If a jar is sealed and you no longer want it, contact us and we will talk it through.

## Cancelling
You can cancel at any time before your order is sent. If you have already paid, we will refund you.`],
  ['privacy', 'Privacy', `This page explains what we do with your information.

## What we collect
- When you order: your name, phone number, delivery address, any notes, and your email if you give it.
- When you send an enquiry: your name, contact details and message.

## What we use it for
We use it to deliver your order, answer you, and keep business records. We share your delivery details with the person delivering your order. We do not sell your information.

## Cookies
The site uses one cookie to remember what is in your cart. We do not use advertising or tracking cookies.

## Your choices
You can ask us to show you, correct or delete the information we hold about you. Contact us and we will help.`],
  ['terms', 'Terms', `These terms apply when you order from this website.

## Orders
Your order is confirmed when we contact you to agree delivery and payment. If we cannot supply something, we will tell you and you will not pay for it.

## Prices
Prices are in Ugandan shillings (UGX). The delivery fee is separate, and we agree it with you before you pay.

## Payment
We arrange payment by mobile money or on delivery, once your order is confirmed. We will never ask for your mobile money PIN.

## Allergies
Our products are made with peanuts, and some contain sesame. Please read the product page and the label before you buy.`],
];

export function seed(db) {
  const p = db.prepare('INSERT INTO products (slug,name,description,best_for,allergy,color,ink,orderable,sort) VALUES (?,?,?,?,?,?,?,?,?)');
  const v = db.prepare('INSERT INTO variants (product_id,label) VALUES (?,?)');
  products.forEach((row, i) => v.run(p.run(...row, i).lastInsertRowid, '500 g'));
  const r = db.prepare('INSERT INTO recipes (slug,title,intro,flavours,prep,servings,ingredients,steps,sort) VALUES (?,?,?,?,?,?,?,?,?)');
  recipes.forEach((row, i) => r.run(...row, i));
  const g = db.prepare('INSERT INTO pages (slug,title,body) VALUES (?,?,?)');
  pages.forEach((row) => g.run(...row));
  const s = db.prepare('INSERT INTO settings (key,value) VALUES (?,?)');
  // Phone and handle are printed on the client's own posters.
  for (const [k, val] of Object.entries({
    tagline: 'From the farmer to the family. From the peanut to possibility.',
    whatsapp: '+256701499974', phone: '', email: '', address: '',
    social_handle: '@hash.emspeanutbutter', facebook: '', instagram: '', tiktok: '',
    delivery_areas: '', cofia_approved: '0', orders_email: '',
    email_customer: '', email_distributor: '', email_grant: '', email_farmer: '', email_training: '', email_other: '',
  })) s.run(k, val);
}
