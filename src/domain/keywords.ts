// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Keyword table for the offline auto-categoriser. One comma-separated string
 * per aisle; every entry is a word or a phrase. Matching (categorise.ts) is
 * plural-insensitive and prefers the longest phrase, then the later word
 * ("chicken stock" is stock, "milk chocolate" is chocolate).
 *
 * Rules for editing: an entry may appear in one aisle only (a test enforces it)
 * and every entry must categorise to its own aisle (a test enforces that too).
 */
import type { Aisle } from './categories'

type Table = Record<Exclude<Aisle, 'other'>, string>

export const KEYWORDS_EN: Table = {
  produce: `apple, banana, orange, lemon, lime, grapefruit, mandarin, clementine, satsuma, tangerine, grape, strawberry,
    blueberry, raspberry, blackberry, cranberry, cherry, peach, nectarine, plum, apricot, pear, kiwi, mango, pineapple,
    papaya, melon, watermelon, cantaloupe, pomegranate, fig, medjool date, avocado, tomato, cherry tomato, plum tomato,
    cucumber, carrot, broccoli, cauliflower, spinach, lettuce, romaine, rocket, arugula, kale, cabbage, red cabbage,
    celery, onion, red onion, spring onion, scallion, shallot, leek, garlic, garlic clove, ginger, potato, sweet potato,
    yam, corn, sweetcorn, corn on the cob, mushroom, courgette, zucchini, squash, butternut squash, pumpkin, aubergine,
    eggplant, asparagus, artichoke, beetroot, beet, radish, turnip, parsnip, swede, fennel, pepper, bell pepper,
    red pepper, green pepper, yellow pepper, chili, chilli, jalapeno, green bean, pea, snow pea, sugar snap, mangetout,
    edamame, bok choy, pak choi, chard, watercress, sprout, brussels sprout, bean sprout, microgreen, lemongrass,
    okra, plantain, salad, mixed salad, salad bag, fruit, vegetable, veg, berry, herb, basil, cilantro, coriander,
    parsley, mint, dill, chive, fresh thyme, fresh rosemary, fresh sage, fresh oregano, fresh basil, fresh mint,
    fresh ginger, spaghetti squash, rhubarb, lychee, passion fruit, dragon fruit, spinach leaf`,
  meat_seafood: `chicken, chicken breast, chicken thigh, chicken wing, chicken leg, drumstick, turkey, duck, beef,
    steak, ribeye, sirloin, fillet steak, mince, ground beef, minced beef, ground turkey, ground pork, pork, pork chop,
    pork belly, lamb, lamb chop, veal, rib, spare rib, brisket, sausage, bacon, gammon, liver, meatball, burger,
    beef burger, burger patty, fillet, cutlet, schnitzel, salmon, salmon fillet, smoked salmon, tuna steak, cod,
    haddock, tilapia, sea bass, trout, mackerel, halibut, shrimp, prawn, crab, lobster, scallop, mussel, clam, oyster,
    squid, calamari, octopus, fish, seafood, hot dog, lardon, oxtail, venison, rabbit, kebab meat, stewing steak,
    diced beef, chicken mince, bratwurst, black pudding, pork loin, whole chicken`,
  deli: `ham, sliced ham, salami, prosciutto, pepperoni, chorizo, mortadella, pastrami, bologna, deli meat, cold cut,
    sliced turkey, hummus, tzatziki, guacamole, coleslaw, potato salad, pasta salad, pate, rotisserie chicken,
    ready meal, fresh pasta, antipasti, quiche, sushi, sandwich, scotch egg, pork pie, fresh soup, falafel, dolmades,
    olive bar, pesto fresh, taramasalata, bresaola, serrano, parma ham`,
  dairy_eggs: `milk, whole milk, skimmed milk, semi skimmed milk, lactose free milk, almond milk, oat milk, soy milk,
    rice milk, plant milk, cashew milk, goat milk, cream, double cream, single cream, whipping cream, heavy cream,
    sour cream, cream cheese, creme fraiche, whipped cream, cheese, cheddar, mozzarella, parmesan, feta, ricotta,
    brie, camembert, gouda, edam, halloumi, mascarpone, cottage cheese, goat cheese, blue cheese, swiss cheese,
    gruyere, provolone, paneer, emmental, stilton, cheese slice, grated cheese, yogurt, yoghurt, greek yogurt, skyr,
    kefir, quark, butter, unsalted butter, margarine, ghee, egg, free range egg, buttermilk, half half, custard,
    tofu, tempeh, seitan, oat drink, vegan cheese, chocolate milk, milkshake`,
  bakery: `bread, white bread, brown bread, wholemeal bread, rye bread, loaf, baguette, sourdough, bagel, croissant,
    roll, bread roll, bun, burger bun, hot dog bun, pita, naan, tortilla, wrap, flatbread, chapati, muffin,
    english muffin, cupcake, cake, doughnut, donut, pastry, danish, scone, crumpet, brioche, ciabatta, focaccia,
    toast, pizza base, pizza dough, pie, brownie, eclair, garlic bread, breadstick, sausage roll, cinnamon roll,
    pain au chocolat, banana bread, pancake, taco shell, sandwich thin, sliced bread, bap, batch loaf, lavash`,
  frozen: `ice cream, gelato, sorbet, popsicle, ice lolly, frozen, frozen pizza, pizza, fish finger, chicken nugget,
    french fry, oven chip, hash brown, waffle, ice, ice cube, frozen yogurt, spring roll, dumpling, puff pastry,
    filo pastry, veggie burger, potato wedge, onion ring, fish cake, frozen fruit, frozen veg, tater tot, gyoza,
    pot sticker, ice pop, ice cream cone, lasagne frozen, crinkle cut, roast potato frozen, frozen berry`,
  beverages: `water, sparkling water, mineral water, soda water, club soda, tonic water, tonic, soda, cola, coke,
    lemonade, juice, orange juice, apple juice, cranberry juice, grape juice, pineapple juice, tomato juice,
    lemon juice, lime juice, smoothie, coffee, instant coffee, espresso, coffee bean, ground coffee, coffee pod,
    tea, tea bag, green tea, black tea, herbal tea, chai, matcha, hot chocolate, iced tea, beer, lager, ale,
    ginger beer, ginger ale, stout, cider, wine, red wine, white wine, rose wine, prosecco, champagne, sparkling wine,
    vodka, gin, rum, whisky, whiskey, tequila, brandy, liqueur, bourbon, vermouth, spirit, kombucha, energy drink,
    sports drink, cordial, coconut water, protein shake, drink, root beer, sparkling juice, cold brew, decaf`,
  snacks: `chip, crisp, potato chip, tortilla chip, popcorn, pretzel, cracker, rice cake, nut, peanut, almond,
    cashew, pistachio, walnut, pecan, hazelnut, macadamia, brazil nut, mixed nut, trail mix, granola bar, cereal bar,
    protein bar, energy bar, candy, sweet, chocolate, dark chocolate, milk chocolate, white chocolate, chocolate bar,
    gummy, lollipop, biscuit, cookie, wafer, jerky, dried fruit, raisin, sultana, dried mango, fruit snack,
    seaweed snack, chewing gum, gum, marshmallow, liquorice, licorice, toffee, fudge, nacho, cheese puff, pork scratching,
    oatcake, flapjack, digestive, shortbread, truffle, jelly bean, sunflower seed, pumpkin seed, snack`,
  pantry: `rice, basmati rice, jasmine rice, brown rice, arborio rice, pasta, spaghetti, penne, fusilli, macaroni,
    tagliatelle, linguine, lasagne, lasagna, noodle, egg noodle, ramen, instant noodle, rice noodle, couscous,
    quinoa, bulgur, oat, rolled oats, porridge, cereal, cornflake, corn flakes, muesli, granola, oil, olive oil,
    vegetable oil, sunflower oil, coconut oil, sesame oil, rapeseed oil, canola oil, chopped tomato, passata,
    tomato paste, tomato puree, bean, kidney bean, black bean, baked bean, cannellini bean, chickpea, lentil,
    butter bean, haricot bean, pinto bean, tuna, sardine, anchovy, soup, stock, stock cube, broth, bouillon,
    chicken stock, beef stock, vegetable stock, jam, marmalade, honey, maple syrup, syrup, golden syrup,
    peanut butter, almond butter, nut butter, nutella, chocolate spread, tahini, coconut milk, condensed milk,
    evaporated milk, olive, pickle, gherkin, caper, sundried tomato, breadcrumb, panko, polenta, gnocchi,
    dried pasta, nori, rice paper, taco kit, fajita kit, lentil soup, tinned fish, tinned fruit, peach slices,
    coconut cream, vegetable soup, tomato soup, dried bean, split pea, mixed bean, refried bean, jackfruit,
    wholewheat pasta, gluten free pasta, breakfast cereal, rice pudding, instant mashed potato, baby corn`,
  spices_sauces: `salt, sea salt, black pepper, white pepper, ground pepper, peppercorn, paprika, smoked paprika,
    cumin, ground coriander, turmeric, cinnamon, nutmeg, clove, cardamom, star anise, saffron, chilli flakes,
    chili flakes, chili powder, cayenne, curry powder, garam masala, masala, mixed herb, oregano, thyme, rosemary,
    sage, bay leaf, tarragon, seasoning, spice, garlic powder, onion powder, mustard, ketchup, mayonnaise, mayo,
    soy sauce, tamari, worcestershire sauce, hot sauce, tabasco, sriracha, bbq sauce, barbecue sauce, teriyaki,
    hoisin, oyster sauce, fish sauce, pesto, salsa, tomato sauce, pasta sauce, sauce, gravy, dressing,
    salad dressing, vinaigrette, balsamic, vinegar, balsamic vinegar, wine vinegar, apple cider vinegar,
    rice vinegar, relish, chutney, harissa, wasabi, curry paste, miso, sesame seed, mint sauce, cranberry sauce,
    apple sauce, aioli, tartar sauce, cajun seasoning, italian seasoning, allspice, fennel seed, mustard seed,
    ground ginger, dried oregano, dried thyme, dried basil, dried parsley, white sauce, sweet chilli sauce, tikka masala`,
  baking: `flour, plain flour, self raising flour, bread flour, wholemeal flour, cornflour, cornstarch, sugar,
    caster sugar, brown sugar, icing sugar, powdered sugar, baking powder, baking soda, bicarbonate, bicarb, yeast,
    vanilla, vanilla extract, cocoa, cocoa powder, chocolate chip, cooking chocolate, baking chocolate, sprinkle,
    food colouring, food coloring, gelatine, gelatin, marzipan, fondant, almond extract, ground almond,
    desiccated coconut, cream of tartar, custard powder, pie filling, cake mix, pancake mix, sweetener, stevia,
    xanthan gum, dried yeast, baking tray liner, glace cherry, mixed peel, almond flour, coconut flour, semolina`,
  household: `toilet paper, toilet roll, kitchen roll, paper towel, tissue, napkin, bin bag, bin liner, trash bag,
    garbage bag, cling film, plastic wrap, aluminium foil, aluminum foil, tin foil, foil, baking paper,
    parchment paper, sandwich bag, freezer bag, zip bag, dish soap, washing up liquid, dishwasher tablet,
    dishwasher salt, dishwasher, detergent, laundry detergent, washing powder, washing liquid, laundry pod,
    fabric softener, bleach, sponge, scourer, cleaning spray, all purpose cleaner, surface cleaner, glass cleaner,
    toilet cleaner, air freshener, candle, match, lighter, battery, light bulb, lightbulb, mop, broom, rubber glove,
    dish cloth, microfibre cloth, laundry, stain remover, descaler, disinfectant, disinfectant wipe, wipe,
    plaster bin bag, paper plate, paper cup, plastic cup, straw, toothpick, tea towel`,
  personal_care: `shampoo, conditioner, body wash, shower gel, soap, hand soap, hand wash, toothpaste, toothbrush,
    mouthwash, floss, dental floss, deodorant, antiperspirant, razor, shaving foam, shaving gel, moisturiser,
    moisturizer, body lotion, lotion, hand cream, face cream, sunscreen, sun cream, lip balm, cotton pad,
    cotton bud, cotton wool, tampon, sanitary pad, panty liner, plaster, band aid, bandage, painkiller,
    paracetamol, ibuprofen, aspirin, vitamin, supplement, perfume, makeup remover, nail polish, hair gel,
    hairspray, hair spray, comb, contact lens solution, hand sanitiser, hand sanitizer, face wash, face mask,
    cough syrup, throat lozenge, antihistamine, condom, tweezers, nail file, hair dye, hair brush`,
  baby_pet: `nappy, diaper, baby wipe, baby food, formula, baby formula, baby milk, dog food, cat food, cat litter,
    dog treat, cat treat, pet food, bird seed, fish food, litter, puppy food, kitten food, dog biscuit,
    dummy, pacifier, teething gel, baby powder, baby lotion, rabbit food, hamster food, dog chew, flea treatment`,
}

/** Small Spanish seed (Pantri v1 shipped en and es). Extend per locale as translations land. */
export const KEYWORDS_ES: Table = {
  produce: `manzana, platano, naranja, limon, fresa, uva, pera, melocoton, tomate, cebolla, ajo, patata, zanahoria,
    lechuga, pimiento, pepino, calabacin, berenjena, champinon, espinaca, aguacate, brocoli, coliflor, platano, sandia, melon, pina, cereza, kiwi, mandarina, puerro, apio, calabaza, judias verdes, perejil, cilantro, albahaca, setas`,
  meat_seafood: `pollo, carne, carne picada, cerdo, ternera, cordero, pescado, gamba, merluza, salmon fresco, pavo, chuleta, bacalao, calamar, mejillon, pechuga de pollo, hamburguesa, salchicha`,
  deli: `jamon, chorizo ibérico, lomo, fiambre`,
  dairy_eggs: `leche, huevo, queso, yogur, mantequilla, nata, leche entera, leche desnatada, queso rallado, queso fresco, margarina, requeson`,
  bakery: `pan, pan de molde, pan integral, barra de pan, baguette, bollo, magdalena, croissant, tortilla de trigo, tostada`,
  frozen: `helado, congelado, guisantes congelados`,
  beverages: `agua, cerveza, vino, zumo, cafe, te, refresco, cava`,
  snacks: `patatas fritas, galleta, chocolatina, frutos secos, aceituna`,
  pantry: `arroz, pasta, aceite, lenteja, garbanzo, atun, cereales, mermelada, miel, caldo`,
  spices_sauces: `sal, pimienta, vinagre, salsa, pimenton, comino`,
  baking: `harina, azucar, levadura`,
  household: `papel higienico, detergente, lejia, esponja, bolsa de basura`,
  personal_care: `champu, jabon, pasta de dientes, desodorante, cepillo de dientes`,
  baby_pet: `panal, comida para perros, comida para gatos, arena para gatos`,
}

export type Locale = 'en' | 'es'
export const KEYWORD_LOCALES: Record<Locale, Table> = { en: KEYWORDS_EN, es: KEYWORDS_ES }

/** Split one table cell into trimmed entries. */
export function entriesOf(cell: string): string[] {
  return cell.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)
}
