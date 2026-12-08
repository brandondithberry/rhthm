export const RECIPE_CATEGORIES = [
  'Chicken & Poultry',
  'Beef & Pork',
  'Seafood',
  'Pasta & Italian',
  'Mexican & Tex-Mex',
  'Asian & Stir-Fry',
  'Soups, Stews & Chili',
  'Vegetarian & Grain Bowls'
];

export function inferRecipeCategory(recipe) {
  const existing = String(recipe?.category || '').trim();
  if (existing && RECIPE_CATEGORIES.includes(existing)) return existing;
  if (existing && existing !== 'Other') return existing;

  const text = [
    recipe?.title || '',
    ...(Array.isArray(recipe?.tags) ? recipe.tags : []),
    ...(Array.isArray(recipe?.ingredients) ? recipe.ingredients.map(i => i?.name || '') : [])
  ].join(' ').toLowerCase();

  if (/\b(soup|stew|chili|chowder|bisque|zuppa)\b/.test(text)) return 'Soups, Stews & Chili';
  if (/\b(taco|enchilada|fajita|burrito|quesadilla|carnitas|salsa verde|tex-mex)\b/.test(text)) return 'Mexican & Tex-Mex';
  if (/\b(teriyaki|stir-fry|stir fry|korean|fried rice|orange chicken|thai|curry|ramen|lo mein|noodle|sriracha|tofu)\b/.test(text)) return 'Asian & Stir-Fry';
  if (/\b(salmon|shrimp|cod|fish|tilapia|tuna|mahi|halibut|scampi|crab|seafood)\b/.test(text)) return 'Seafood';
  if (/\b(pasta|spaghetti|ziti|lasagna|tortellini|alfredo|gnocchi|marinara|parmesan|pesto|pizza|italian|fettuccine|penne|orzo)\b/.test(text)) return 'Pasta & Italian';
  if (/\b(falafel|chickpea|quinoa|lentil|caprese|vegetarian|veggie|tofu)\b/.test(text) && !/\b(chicken|beef|pork|steak|sausage|turkey|salmon|shrimp)\b/.test(text)) {
    return 'Vegetarian & Grain Bowls';
  }
  if (/\b(steak|beef|pork|roast|meatloaf|burger|brisket|sausage|carnitas|shepherd)\b/.test(text)) return 'Beef & Pork';
  if (/\b(chicken|turkey|poultry|souvlaki)\b/.test(text)) return 'Chicken & Poultry';
  return 'Other';
}

export const HIGH_RATED_DINNER_RECIPES = [
  // =========================================================================
  // 1. CHICKEN & POULTRY (9)
  // =========================================================================
  {
    id: 'rec_cat_marry_me_chicken',
    title: 'Marry Me Chicken',
    category: 'Chicken & Poultry',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '25m',
    servings: 6,
    tags: ['Comfort Food', 'One-Pot', 'High-Protein'],
    ingredients: [
      { name: 'Boneless skinless chicken breasts', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Sun-dried tomatoes in oil', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Heavy cream', qty: '1 cup', aisle: 'Dairy' },
      { name: 'Chicken broth', qty: '1 cup', aisle: 'Pantry' },
      { name: 'Grated parmesan cheese', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Garlic cloves', qty: '4', aisle: 'Produce' },
      { name: 'Fresh spinach', qty: '2 cups', aisle: 'Produce' }
    ],
    steps: [
      'Season chicken breasts with salt, pepper, and Italian seasoning, then sear in olive oil 4–5 minutes per side until golden; transfer to a plate.',
      'Saute minced garlic in the same skillet for 30 seconds, then whisk in chicken broth, heavy cream, parmesan, and chopped sun-dried tomatoes.',
      'Simmer sauce 4 minutes until thickened, stir in fresh spinach until wilted, and return chicken to spoon sauce over top for 3 minutes.'
    ]
  },
  {
    id: 'rec_cat_lemon_herb_chicken',
    title: 'Lemon Herb Roast Chicken & Carrots',
    category: 'Chicken & Poultry',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '35m',
    servings: 6,
    tags: ['Sheet Pan', 'Healthy', 'High-Protein'],
    ingredients: [
      { name: 'Chicken thighs', qty: '2.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Carrots', qty: '1.5 lb', aisle: 'Produce' },
      { name: 'Baby gold potatoes', qty: '1.5 lb', aisle: 'Produce' },
      { name: 'Fresh lemons', qty: '2', aisle: 'Produce' },
      { name: 'Olive oil', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Garlic cloves', qty: '5', aisle: 'Produce' },
      { name: 'Fresh rosemary & thyme', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 425°F and line a large rimmed baking sheet with parchment paper.',
      'Toss chicken thighs, sliced carrots, and halved baby potatoes with olive oil, lemon juice, minced garlic, chopped herbs, salt, and pepper.',
      'Roast 32–35 minutes until chicken reaches 165°F and carrots and potatoes are caramelized and tender.'
    ]
  },
  {
    id: 'rec_cat_honey_garlic_chicken',
    title: 'Crispy Honey Garlic Chicken Thighs',
    category: 'Chicken & Poultry',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '25m',
    servings: 6,
    tags: ['Quick', 'Kid-Friendly', 'High-Protein'],
    ingredients: [
      { name: 'Boneless skinless chicken thighs', qty: '2.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Honey', qty: '1/3 cup', aisle: 'Pantry' },
      { name: 'Soy sauce', qty: '1/4 cup', aisle: 'Pantry' },
      { name: 'Garlic cloves', qty: '6', aisle: 'Produce' },
      { name: 'Cornstarch', qty: '2 tbsp', aisle: 'Pantry' },
      { name: 'Rice vinegar', qty: '1 tbsp', aisle: 'Pantry' },
      { name: 'Green onions', qty: '4', aisle: 'Produce' }
    ],
    steps: [
      'Toss chicken thighs in cornstarch, salt, and pepper, then sear in an oiled oven-safe skillet until crisp and golden on both sides.',
      'Whisk together honey, soy sauce, rice vinegar, and minced garlic, then pour around the chicken.',
      'Simmer 5–6 minutes until the glaze bubbles and coats the chicken, then top with sliced green onions.'
    ]
  },
  {
    id: 'rec_cat_tuscan_chicken',
    title: 'Creamy Tuscan Chicken',
    category: 'Chicken & Poultry',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '25m',
    servings: 6,
    tags: ['One-Pot', 'Comfort Food', 'High-Protein'],
    ingredients: [
      { name: 'Boneless skinless chicken breasts', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Cherry tomatoes', qty: '1 pint', aisle: 'Produce' },
      { name: 'Baby spinach', qty: '4 cups', aisle: 'Produce' },
      { name: 'Heavy cream', qty: '1.25 cups', aisle: 'Dairy' },
      { name: 'Grated parmesan cheese', qty: '3/4 cup', aisle: 'Dairy' },
      { name: 'Garlic cloves', qty: '4', aisle: 'Produce' },
      { name: 'Butter', qty: '2 tbsp', aisle: 'Dairy' }
    ],
    steps: [
      'Season and pan-sear chicken breasts in butter and olive oil for 5 minutes per side until cooked through; set aside.',
      'Add garlic and halved cherry tomatoes to the skillet and cook 3 minutes until tomatoes soften and burst.',
      'Pour in cream and parmesan, stir until smooth, fold in spinach until wilted, and nestle chicken back into the sauce.'
    ]
  },
  {
    id: 'rec_cat_chicken_parmesan',
    title: 'Baked Chicken Parmesan',
    category: 'Chicken & Poultry',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '30m',
    servings: 6,
    tags: ['Kid-Friendly', 'Comfort Food'],
    ingredients: [
      { name: 'Chicken cutlets', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Panko breadcrumbs', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Marinara sauce', qty: '24 oz', aisle: 'Pantry' },
      { name: 'Shredded mozzarella cheese', qty: '2 cups', aisle: 'Dairy' },
      { name: 'Grated parmesan cheese', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Eggs', qty: '2', aisle: 'Dairy' },
      { name: 'Spaghetti pasta', qty: '1 lb', aisle: 'Pantry' }
    ],
    steps: [
      'Preheat oven to 425°F. Dip chicken cutlets in beaten egg, then press into a mixture of panko breadcrumbs and parmesan.',
      'Bake breaded cutlets on an oiled sheet pan for 18 minutes until crisp, then spoon marinara and mozzarella over each.',
      'Broil or bake 5–7 minutes until cheese bubbles while boiling spaghetti to serve alongside.'
    ]
  },
  {
    id: 'rec_cat_greek_souvlaki',
    title: 'Greek Lemon Chicken Souvlaki Bowls',
    category: 'Chicken & Poultry',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '20m',
    servings: 6,
    tags: ['Healthy', 'Grill', 'High-Protein'],
    ingredients: [
      { name: 'Chicken tenderloins', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Jasmine or basmati rice', qty: '2 cups', aisle: 'Pantry' },
      { name: 'English cucumber', qty: '1', aisle: 'Produce' },
      { name: 'Cherry tomatoes', qty: '1 pint', aisle: 'Produce' },
      { name: 'Feta cheese', qty: '6 oz', aisle: 'Dairy' },
      { name: 'Plain Greek yogurt', qty: '1 cup', aisle: 'Dairy' },
      { name: 'Fresh lemon & oregano', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Marinate diced chicken in lemon juice, olive oil, garlic, oregano, salt, and pepper for 15 minutes while cooking rice.',
      'Stir grated cucumber, lemon juice, dill, and salt into Greek yogurt to make quick tzatziki sauce.',
      'Grill or sear chicken until charred and juicy, then build bowls with rice, tomatoes, cucumbers, feta, and tzatziki.'
    ]
  },
  {
    id: 'rec_cat_bbq_pulled_chicken',
    title: 'Slow-Cooker BBQ Pulled Chicken Sandwiches',
    category: 'Chicken & Poultry',
    rating: 4.8,
    prepTime: '10m',
    cookTime: '4h',
    servings: 6,
    tags: ['Slow Cooker', 'Kid-Friendly', 'Make-Ahead'],
    ingredients: [
      { name: 'Boneless skinless chicken breasts', qty: '2.5 lb', aisle: 'Meat & Seafood' },
      { name: 'BBQ sauce', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Apple cider vinegar', qty: '2 tbsp', aisle: 'Pantry' },
      { name: 'Brioche hamburger buns', qty: '8', aisle: 'Bakery' },
      { name: 'Coleslaw mix', qty: '1 bag', aisle: 'Produce' },
      { name: 'Sliced cheddar cheese', qty: '6 slices', aisle: 'Dairy' }
    ],
    steps: [
      'Place chicken breasts in the slow cooker with BBQ sauce, apple cider vinegar, garlic powder, and smoked paprika.',
      'Cook on High 3–4 hours or Low 6 hours until tender enough to shred easily with two forks.',
      'Stir shredded chicken back into the warm BBQ sauce and pile onto toasted brioche buns with cheddar and coleslaw.'
    ]
  },
  {
    id: 'rec_cat_balsamic_sheet_chicken',
    title: 'Sheet-Pan Balsamic Chicken & Roasted Veggies',
    category: 'Chicken & Poultry',
    rating: 4.8,
    prepTime: '15m',
    cookTime: '25m',
    servings: 6,
    tags: ['Sheet Pan', 'Healthy', 'Quick'],
    ingredients: [
      { name: 'Chicken breasts', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Broccoli florets', qty: '4 cups', aisle: 'Produce' },
      { name: 'Bell peppers', qty: '2', aisle: 'Produce' },
      { name: 'Red onion', qty: '1', aisle: 'Produce' },
      { name: 'Balsamic vinegar', qty: '1/3 cup', aisle: 'Pantry' },
      { name: 'Olive oil', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Honey', qty: '1 tbsp', aisle: 'Pantry' }
    ],
    steps: [
      'Preheat oven to 425°F and whisk balsamic vinegar, olive oil, honey, garlic, and Italian seasoning.',
      'Toss sliced chicken breasts, broccoli, chopped peppers, and red onion with the balsamic glaze on a large sheet pan.',
      'Roast 22–25 minutes until chicken is cooked through and vegetables are tender with crisp edges.'
    ]
  },
  {
    id: 'rec_cat_chicken_pot_pie',
    title: 'Classic Homemade Chicken Pot Pie',
    category: 'Chicken & Poultry',
    rating: 4.9,
    prepTime: '20m',
    cookTime: '35m',
    servings: 6,
    tags: ['Comfort Food', 'Kid-Friendly'],
    ingredients: [
      { name: 'Cooked shredded chicken', qty: '3 cups', aisle: 'Meat & Seafood' },
      { name: 'Refrigerated pie crusts', qty: '2', aisle: 'Dairy' },
      { name: 'Frozen mixed peas and carrots', qty: '2 cups', aisle: 'Frozen' },
      { name: 'Chicken broth', qty: '2 cups', aisle: 'Pantry' },
      { name: 'Whole milk', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Butter', qty: '1/3 cup', aisle: 'Dairy' },
      { name: 'All-purpose flour', qty: '1/3 cup', aisle: 'Pantry' }
    ],
    steps: [
      'Preheat oven to 425°F. Melt butter in a saucepan, whisk in flour for 1 minute, then slowly whisk in broth and milk until thick.',
      'Fold in shredded chicken, frozen peas and carrots, diced onion, thyme, salt, and pepper.',
      'Pour filling into a pie dish lined with crust, top with the second crust, cut steam vents, and bake 32–35 minutes until golden.'
    ]
  },

  // =========================================================================
  // 2. BEEF & PORK (9)
  // =========================================================================
  {
    id: 'rec_cat_smash_burgers',
    title: 'Classic Homemade Beef Smash Burgers',
    category: 'Beef & Pork',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'Kid-Friendly', 'Grill'],
    ingredients: [
      { name: 'Ground beef (80/20)', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'American or cheddar cheese slices', qty: '8 slices', aisle: 'Dairy' },
      { name: 'Brioche burger buns', qty: '6', aisle: 'Bakery' },
      { name: 'Iceberg or romaine lettuce', qty: '1 head', aisle: 'Produce' },
      { name: 'Roma tomatoes', qty: '2', aisle: 'Produce' },
      { name: 'Dill pickle chips', qty: '1 jar', aisle: 'Pantry' },
      { name: 'Ketchup & mustard', qty: '1/2 cup', aisle: 'Pantry' }
    ],
    steps: [
      'Divide ground beef loosely into 12 small balls and toast buttered burger buns in a hot cast-iron skillet.',
      'Place beef balls onto the smoking hot skillet, smash flat with a sturdy spatula, season with salt and pepper, and sear 2 minutes until lacy edges crisp.',
      'Flip, immediately add cheese slices, cook 1 minute more, and stack double patties on toasted buns with pickles, lettuce, and tomato.'
    ]
  },
  {
    id: 'rec_cat_steak_bites_potatoes',
    title: 'Garlic Butter Steak Bites & Potatoes',
    category: 'Beef & Pork',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'One-Pot', 'High-Protein'],
    ingredients: [
      { name: 'Top sirloin steak', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Baby gold potatoes', qty: '1.5 lb', aisle: 'Produce' },
      { name: 'Butter', qty: '4 tbsp', aisle: 'Dairy' },
      { name: 'Garlic cloves', qty: '5', aisle: 'Produce' },
      { name: 'Olive oil', qty: '2 tbsp', aisle: 'Pantry' },
      { name: 'Fresh parsley', qty: '1/4 cup', aisle: 'Produce' }
    ],
    steps: [
      'Cut baby potatoes into bite-size quarters and sear in olive oil in a large skillet for 10–12 minutes until crispy and fork-tender; transfer out.',
      'Pat cubed sirloin dry, season generously, and sear in the hot skillet 2 minutes per side until browned.',
      'Lower heat, toss in butter and minced garlic until fragrant, return potatoes to coat in garlic butter, and sprinkle with parsley.'
    ]
  },
  {
    id: 'rec_cat_mississippi_pot_roast',
    title: 'Slow-Cooker Mississippi Pot Roast',
    category: 'Beef & Pork',
    rating: 5.0,
    prepTime: '10m',
    cookTime: '8h',
    servings: 6,
    tags: ['Slow Cooker', 'Comfort Food', 'Make-Ahead'],
    ingredients: [
      { name: 'Beef chuck roast', qty: '3.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Ranch seasoning packet', qty: '1', aisle: 'Pantry' },
      { name: 'Au jus gravy mix packet', qty: '1', aisle: 'Pantry' },
      { name: 'Butter', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Pepperoncini peppers', qty: '8', aisle: 'Pantry' },
      { name: 'Russet or Yukon potatoes', qty: '2 lb', aisle: 'Produce' }
    ],
    steps: [
      'Place chuck roast in the slow cooker and sprinkle evenly with ranch seasoning and au jus mix.',
      'Set the stick of butter and whole pepperoncini peppers right on top with a splash of pepper brine.',
      'Cover and cook on Low 8 hours until fall-apart tender, then shred and serve with mashed potatoes.'
    ]
  },
  {
    id: 'rec_cat_honey_pork_tenderloin',
    title: 'Honey Garlic Glazed Pork Tenderloin',
    category: 'Beef & Pork',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '25m',
    servings: 6,
    tags: ['Healthy', 'High-Protein', 'Sheet Pan'],
    ingredients: [
      { name: 'Pork tenderloins', qty: '2.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Honey', qty: '1/3 cup', aisle: 'Pantry' },
      { name: 'Soy sauce', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Whole grain mustard', qty: '1 tbsp', aisle: 'Pantry' },
      { name: 'Garlic cloves', qty: '4', aisle: 'Produce' },
      { name: 'Green beans', qty: '1 lb', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 400°F. Sear seasoned pork tenderloins in an oven-safe skillet until golden on top and bottom.',
      'Whisk honey, soy sauce, mustard, and garlic, pour over the pork, and add trimmed green beans around the pan.',
      'Roast 15–18 minutes until pork reaches 145°F internal temperature; rest 5 minutes before slicing and spooning glaze on top.'
    ]
  },
  {
    id: 'rec_cat_classic_meatloaf',
    title: 'Classic Glazed Beef Meatloaf & Mashed Potatoes',
    category: 'Beef & Pork',
    rating: 4.8,
    prepTime: '15m',
    cookTime: '55m',
    servings: 6,
    tags: ['Comfort Food', 'Kid-Friendly'],
    ingredients: [
      { name: 'Lean ground beef', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Panko or regular breadcrumbs', qty: '3/4 cup', aisle: 'Pantry' },
      { name: 'Whole milk', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Eggs', qty: '2', aisle: 'Dairy' },
      { name: 'Ketchup', qty: '3/4 cup', aisle: 'Pantry' },
      { name: 'Yellow onion', qty: '1', aisle: 'Produce' },
      { name: 'Russet potatoes', qty: '2.5 lb', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 375°F. Gently mix ground beef, diced onion, breadcrumbs, milk, eggs, Worcestershire sauce, salt, and pepper; shape into a loaf.',
      'Whisk ketchup with brown sugar and mustard; brush half over the loaf and bake 40 minutes.',
      'Brush with remaining glaze, bake 15 minutes more until 160°F, and serve with boiled mashed potatoes.'
    ]
  },
  {
    id: 'rec_cat_pulled_pork_sliders',
    title: 'Slow-Cooker Pulled Pork Sliders',
    category: 'Beef & Pork',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '8h',
    servings: 6,
    tags: ['Slow Cooker', 'Kid-Friendly', 'Make-Ahead'],
    ingredients: [
      { name: 'Pork shoulder (Boston butt)', qty: '3.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Sweet Hawaiian slider rolls', qty: '12', aisle: 'Bakery' },
      { name: 'BBQ sauce', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Brown sugar & smoked paprika', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Apple cider vinegar', qty: '1/4 cup', aisle: 'Pantry' },
      { name: 'Cabbage slaw mix', qty: '1 bag', aisle: 'Produce' }
    ],
    steps: [
      'Rub pork shoulder with brown sugar, smoked paprika, garlic powder, salt, and pepper and place in the slow cooker with apple cider vinegar.',
      'Cook on Low 8 hours until fork-tender, drain excess liquid, and shred thoroughly.',
      'Toss shredded pork in warm BBQ sauce and serve piled onto soft Hawaiian rolls with crisp slaw.'
    ]
  },
  {
    id: 'rec_cat_shepherds_pie',
    title: 'Shepherd\'s Pie with Cheesy Mashed Potatoes',
    category: 'Beef & Pork',
    rating: 4.9,
    prepTime: '20m',
    cookTime: '35m',
    servings: 6,
    tags: ['Comfort Food', 'Make-Ahead'],
    ingredients: [
      { name: 'Ground beef', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Yukon gold potatoes', qty: '2 lb', aisle: 'Produce' },
      { name: 'Frozen peas & carrots', qty: '2 cups', aisle: 'Frozen' },
      { name: 'Beef broth', qty: '1 cup', aisle: 'Pantry' },
      { name: 'Tomato paste', qty: '2 tbsp', aisle: 'Pantry' },
      { name: 'Sharp cheddar cheese', qty: '1 cup', aisle: 'Dairy' },
      { name: 'Butter', qty: '3 tbsp', aisle: 'Dairy' }
    ],
    steps: [
      'Boil peeled Yukon gold potatoes until tender, then mash smooth with butter, milk, and shredded cheddar cheese.',
      'Brown ground beef with diced onion and garlic, stir in tomato paste, flour, beef broth, Worcestershire, and frozen peas and carrots; simmer until thick.',
      'Transfer beef filling to a baking dish, spread cheesy mashed potatoes evenly on top, and bake at 400°F for 25 minutes until golden.'
    ]
  },
  {
    id: 'rec_cat_sausage_peppers_sheet',
    title: 'Sheet-Pan Smoked Sausage, Peppers & Potatoes',
    category: 'Beef & Pork',
    rating: 4.8,
    prepTime: '10m',
    cookTime: '25m',
    servings: 6,
    tags: ['Sheet Pan', 'Quick', 'Kid-Friendly'],
    ingredients: [
      { name: 'Smoked sausage links', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Baby red potatoes', qty: '1.5 lb', aisle: 'Produce' },
      { name: 'Bell peppers', qty: '3', aisle: 'Produce' },
      { name: 'Yellow onion', qty: '1', aisle: 'Produce' },
      { name: 'Olive oil', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Grated parmesan cheese', qty: '1/3 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Preheat oven to 400°F. Slice smoked sausage into coins and cut potatoes, bell peppers, and onion into bite-sized pieces.',
      'Toss everything on two sheet pans with olive oil, garlic powder, Italian seasoning, salt, and pepper.',
      'Roast 25 minutes, stirring halfway, until potatoes are tender and sausage edges are browned; finish with parmesan.'
    ]
  },
  {
    id: 'rec_cat_french_dip_sandwiches',
    title: 'Slow-Cooker French Dip Sandwiches with Au Jus',
    category: 'Beef & Pork',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '6h',
    servings: 6,
    tags: ['Slow Cooker', 'Comfort Food'],
    ingredients: [
      { name: 'Beef chuck roast', qty: '3 lb', aisle: 'Meat & Seafood' },
      { name: 'Hoagie rolls', qty: '6', aisle: 'Bakery' },
      { name: 'Provolone cheese slices', qty: '12 slices', aisle: 'Dairy' },
      { name: 'Beef broth', qty: '3 cups', aisle: 'Pantry' },
      { name: 'Soy sauce', qty: '1/4 cup', aisle: 'Pantry' },
      { name: 'Yellow onion', qty: '1', aisle: 'Produce' }
    ],
    steps: [
      'Place sliced onion and seasoned chuck roast into the slow cooker, then pour in beef broth, soy sauce, and garlic.',
      'Cook on Low 6–7 hours until tender, shred the beef cleanly, and strain the warm cooking broth for dipping.',
      'Pile beef onto split hoagie rolls, top with provolone, broil 2 minutes until melted, and serve with cups of hot au jus.'
    ]
  },

  // =========================================================================
  // 3. SEAFOOD (7)
  // =========================================================================
  {
    id: 'rec_cat_honey_garlic_salmon',
    title: 'Sheet-Pan Honey Garlic Salmon & Broccoli',
    category: 'Seafood',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '18m',
    servings: 6,
    tags: ['Quick', 'Sheet Pan', 'Healthy'],
    ingredients: [
      { name: 'Salmon fillets', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Broccoli florets', qty: '6 cups', aisle: 'Produce' },
      { name: 'Baby potatoes', qty: '1.5 lb', aisle: 'Produce' },
      { name: 'Honey', qty: '1/3 cup', aisle: 'Pantry' },
      { name: 'Soy sauce', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Garlic cloves', qty: '4', aisle: 'Produce' },
      { name: 'Lemon', qty: '1', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 400°F. Toss halved baby potatoes with olive oil and roast 10 minutes on a large sheet pan first.',
      'Whisk honey, soy sauce, minced garlic, and lemon juice together.',
      'Arrange salmon fillets and broccoli florets on the pan, brush glaze over salmon, and bake 12–14 minutes until salmon flakes cleanly.'
    ]
  },
  {
    id: 'rec_cat_shrimp_scampi',
    title: 'Lemon Garlic Butter Shrimp Scampi',
    category: 'Seafood',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '12m',
    servings: 6,
    tags: ['Quick', 'One-Pot', 'High-Protein'],
    ingredients: [
      { name: 'Large peeled shrimp', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Linguine pasta', qty: '1 lb', aisle: 'Pantry' },
      { name: 'Butter', qty: '4 tbsp', aisle: 'Dairy' },
      { name: 'Garlic cloves', qty: '6', aisle: 'Produce' },
      { name: 'Fresh lemons', qty: '2', aisle: 'Produce' },
      { name: 'Fresh parsley', qty: '1/2 cup', aisle: 'Produce' },
      { name: 'Chicken broth', qty: '1/2 cup', aisle: 'Pantry' }
    ],
    steps: [
      'Boil salted water and cook linguine until al dente; reserve 1/2 cup pasta water.',
      'Saute minced garlic in butter and olive oil for 1 minute, add shrimp, and cook 2–3 minutes until pink and curled.',
      'Pour in chicken broth and fresh lemon juice, simmer briefly, and toss with linguine and chopped parsley.'
    ]
  },
  {
    id: 'rec_cat_baja_fish_tacos',
    title: 'Crispy Baja Fish Tacos with Lime Crema',
    category: 'Seafood',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'Healthy', 'Kid-Friendly'],
    ingredients: [
      { name: 'Cod or mahi-mahi fillets', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Corn or flour tortillas', qty: '12', aisle: 'Bakery' },
      { name: 'Shredded cabbage slaw', qty: '3 cups', aisle: 'Produce' },
      { name: 'Sour cream', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Fresh limes', qty: '3', aisle: 'Produce' },
      { name: 'Avocado', qty: '2', aisle: 'Produce' },
      { name: 'Chili powder & cumin', qty: '2 tbsp', aisle: 'Pantry' }
    ],
    steps: [
      'Season fish strips with chili powder, cumin, garlic powder, and salt, then pan-sear or bake at 425°F for 10–12 minutes until flaky.',
      'Whisk sour cream with lime juice, lime zest, and a pinch of salt to make creamy lime sauce.',
      'Tuck warm fish into charred tortillas and top with crunchy cabbage slaw, sliced avocado, and lime crema.'
    ]
  },
  {
    id: 'rec_cat_panko_crusted_cod',
    title: 'Crispy Baked Panko-Crusted Cod',
    category: 'Seafood',
    rating: 4.8,
    prepTime: '10m',
    cookTime: '18m',
    servings: 6,
    tags: ['Quick', 'Sheet Pan', 'Healthy'],
    ingredients: [
      { name: 'Fresh cod fillets', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Panko breadcrumbs', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Butter', qty: '3 tbsp', aisle: 'Dairy' },
      { name: 'Grated parmesan cheese', qty: '1/3 cup', aisle: 'Dairy' },
      { name: 'Fresh lemon', qty: '1', aisle: 'Produce' },
      { name: 'Mayonnaise or Dijon mustard', qty: '1/4 cup', aisle: 'Pantry' },
      { name: 'Asparagus or green beans', qty: '1.5 lb', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 425°F. Mix panko breadcrumbs with melted butter, parmesan, garlic powder, and dried parsley.',
      'Brush cod fillets lightly with mayonnaise or Dijon so the topping sticks, press panko mixture firmly on top, and place on a pan with asparagus.',
      'Bake 14–16 minutes until cod flakes cleanly and the crust is golden brown; squeeze fresh lemon over top.'
    ]
  },
  {
    id: 'rec_cat_maple_dijon_salmon',
    title: 'Maple Dijon Glazed Salmon',
    category: 'Seafood',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '16m',
    servings: 6,
    tags: ['Quick', 'Healthy', 'High-Protein'],
    ingredients: [
      { name: 'Salmon fillets', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Pure maple syrup', qty: '1/4 cup', aisle: 'Pantry' },
      { name: 'Whole grain Dijon mustard', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Lemon', qty: '1', aisle: 'Produce' },
      { name: 'Garlic cloves', qty: '3', aisle: 'Produce' },
      { name: 'Jasmine rice', qty: '2 cups', aisle: 'Pantry' }
    ],
    steps: [
      'Preheat oven to 400°F. Whisk maple syrup, Dijon mustard, lemon juice, minced garlic, salt, and pepper.',
      'Line a baking sheet with foil, place salmon skin-side down, and brush generously with the maple Dijon glaze.',
      'Bake 14–16 minutes until cooked through and caramelized at the edges; serve over steamed jasmine rice.'
    ]
  },
  {
    id: 'rec_cat_cajun_shrimp_skillet',
    title: 'Cajun Shrimp & Sausage Skillet',
    category: 'Seafood',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'One-Pot', 'High-Protein'],
    ingredients: [
      { name: 'Large raw shrimp', qty: '1.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Andouille or smoked sausage', qty: '14 oz', aisle: 'Meat & Seafood' },
      { name: 'Bell peppers', qty: '2', aisle: 'Produce' },
      { name: 'Zucchini', qty: '2', aisle: 'Produce' },
      { name: 'Cajun seasoning', qty: '2 tbsp', aisle: 'Pantry' },
      { name: 'Olive oil', qty: '2 tbsp', aisle: 'Pantry' },
      { name: 'Lemon', qty: '1', aisle: 'Produce' }
    ],
    steps: [
      'Brown sliced sausage rounds in a large skillet over medium-high heat for 4 minutes until seared; remove briefly.',
      'Toss chopped bell peppers and zucchini in the pan for 4–5 minutes until crisp-tender.',
      'Add shrimp and Cajun seasoning, sear 3 minutes until pink, return sausage to toss together, and finish with lemon juice.'
    ]
  },
  {
    id: 'rec_cat_mediterranean_salmon_orzo',
    title: 'Mediterranean Baked Salmon with Orzo',
    category: 'Seafood',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '22m',
    servings: 6,
    tags: ['Healthy', 'High-Protein'],
    ingredients: [
      { name: 'Salmon fillets', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Orzo pasta', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Cherry tomatoes', qty: '1 pint', aisle: 'Produce' },
      { name: 'Baby spinach', qty: '3 cups', aisle: 'Produce' },
      { name: 'Crumbled feta cheese', qty: '4 oz', aisle: 'Dairy' },
      { name: 'Chicken or vegetable broth', qty: '3 cups', aisle: 'Pantry' },
      { name: 'Lemon & oregano', qty: '1', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 400°F. Toast dry orzo in olive oil in an oven-safe skillet, then stir in broth, halved cherry tomatoes, lemon zest, and oregano.',
      'Nestle seasoned salmon fillets on top of the simmering orzo mixture.',
      'Bake 18–20 minutes until orzo absorbs the broth and salmon flakes; fold in spinach and sprinkle feta before serving.'
    ]
  },

  // =========================================================================
  // 4. PASTA & ITALIAN (8)
  // =========================================================================
  {
    id: 'rec_cat_creamy_tomato_tortellini',
    title: 'One-Pot Creamy Tomato Cheese Tortellini',
    category: 'Pasta & Italian',
    rating: 4.9,
    prepTime: '5m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'One-Pot', 'Kid-Friendly', 'Vegetarian'],
    ingredients: [
      { name: 'Refrigerated cheese tortellini', qty: '28 oz', aisle: 'Dairy' },
      { name: 'Marinara sauce', qty: '24 oz', aisle: 'Pantry' },
      { name: 'Vegetable broth', qty: '2.5 cups', aisle: 'Pantry' },
      { name: 'Baby spinach', qty: '4 cups', aisle: 'Produce' },
      { name: 'Cream cheese', qty: '6 oz', aisle: 'Dairy' },
      { name: 'Grated parmesan cheese', qty: '1/2 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Bring marinara sauce and vegetable broth to a gentle simmer in a wide Dutch oven or deep skillet.',
      'Stir in cheese tortellini, cover, and cook 6–7 minutes until plump and tender.',
      'Whisk in cubed cream cheese until silky smooth, fold in baby spinach until wilted, and top with parmesan.'
    ]
  },
  {
    id: 'rec_cat_three_cheese_ziti',
    title: 'Classic Three-Cheese Baked Ziti',
    category: 'Pasta & Italian',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '30m',
    servings: 6,
    tags: ['Comfort Food', 'Kid-Friendly', 'Make-Ahead'],
    ingredients: [
      { name: 'Ziti or penne pasta', qty: '1 lb', aisle: 'Pantry' },
      { name: 'Marinara sauce', qty: '32 oz', aisle: 'Pantry' },
      { name: 'Ricotta cheese', qty: '15 oz', aisle: 'Dairy' },
      { name: 'Shredded mozzarella cheese', qty: '2.5 cups', aisle: 'Dairy' },
      { name: 'Grated parmesan cheese', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Italian seasoning & garlic', qty: '2 tbsp', aisle: 'Pantry' }
    ],
    steps: [
      'Preheat oven to 375°F and boil ziti 2 minutes short of al dente, then drain cleanly.',
      'Toss pasta with marinara, garlic, Italian seasoning, and dollops of ricotta cheese in a large 9x13 baking dish.',
      'Cover top evenly with shredded mozzarella and parmesan, then bake 25–30 minutes until bubbly and golden.'
    ]
  },
  {
    id: 'rec_cat_spaghetti_meatballs',
    title: 'Spaghetti & Homemade Garlic Herb Meatballs',
    category: 'Pasta & Italian',
    rating: 4.9,
    prepTime: '20m',
    cookTime: '30m',
    servings: 6,
    tags: ['Comfort Food', 'Kid-Friendly'],
    ingredients: [
      { name: 'Ground beef & pork blend', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Spaghetti pasta', qty: '1.5 lb', aisle: 'Pantry' },
      { name: 'Crushed tomatoes or marinara', qty: '32 oz', aisle: 'Pantry' },
      { name: 'Italian breadcrumbs', qty: '3/4 cup', aisle: 'Pantry' },
      { name: 'Eggs', qty: '2', aisle: 'Dairy' },
      { name: 'Grated parmesan cheese', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Fresh basil & garlic', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Gently mix meat, breadcrumbs, eggs, parmesan, minced garlic, and chopped parsley; roll into 1.5-inch meatballs.',
      'Bake meatballs at 400°F for 18 minutes or brown in a pot, then simmer in marinara sauce for 15 minutes.',
      'Boil spaghetti until al dente, toss lightly with sauce, and serve topped with meatballs and fresh basil.'
    ]
  },
  {
    id: 'rec_cat_chicken_alfredo',
    title: 'Creamy Chicken Alfredo Fettuccine',
    category: 'Pasta & Italian',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '20m',
    servings: 6,
    tags: ['Quick', 'Comfort Food', 'Kid-Friendly'],
    ingredients: [
      { name: 'Chicken breasts', qty: '1.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Fettuccine pasta', qty: '1 lb', aisle: 'Pantry' },
      { name: 'Heavy cream', qty: '2 cups', aisle: 'Dairy' },
      { name: 'Butter', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Freshly grated parmesan cheese', qty: '1.5 cups', aisle: 'Dairy' },
      { name: 'Garlic cloves', qty: '4', aisle: 'Produce' }
    ],
    steps: [
      'Season and sear sliced chicken breasts in butter until golden and cooked through; set warm on a plate while boiling fettuccine.',
      'In the same pan, melt remaining butter with minced garlic for 1 minute, pour in heavy cream, and simmer 4 minutes.',
      'Whisk in parmesan until velvety, toss with drained fettuccine and a splash of pasta water, and top with sliced chicken.'
    ]
  },
  {
    id: 'rec_cat_beef_lasagna',
    title: 'Classic Beef & Ricotta Lasagna',
    category: 'Pasta & Italian',
    rating: 5.0,
    prepTime: '25m',
    cookTime: '50m',
    servings: 8,
    tags: ['Comfort Food', 'Make-Ahead'],
    ingredients: [
      { name: 'Ground beef & Italian sausage', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Lasagna noodles', qty: '1 box', aisle: 'Pantry' },
      { name: 'Marinara sauce', qty: '48 oz', aisle: 'Pantry' },
      { name: 'Ricotta cheese', qty: '15 oz', aisle: 'Dairy' },
      { name: 'Shredded mozzarella cheese', qty: '4 cups', aisle: 'Dairy' },
      { name: 'Grated parmesan cheese', qty: '3/4 cup', aisle: 'Dairy' },
      { name: 'Egg', qty: '1', aisle: 'Dairy' }
    ],
    steps: [
      'Brown beef and sausage, stir in marinara sauce, and simmer 10 minutes. Mix ricotta, egg, parmesan, and parsley in a bowl.',
      'Layer meat sauce, cooked noodles, ricotta mix, and mozzarella three times inside a deep 9x13 dish.',
      'Cover loosely with foil and bake at 375°F for 35 minutes, uncover and bake 15 minutes more until golden; rest 15 minutes before slicing.'
    ]
  },
  {
    id: 'rec_cat_sausage_gnocchi',
    title: 'Crispy Pan-Seared Gnocchi with Sausage & Spinach',
    category: 'Pasta & Italian',
    rating: 4.9,
    prepTime: '5m',
    cookTime: '18m',
    servings: 6,
    tags: ['Quick', 'One-Pot'],
    ingredients: [
      { name: 'Shelf-stable potato gnocchi', qty: '2 lb', aisle: 'Pantry' },
      { name: 'Mild Italian sausage', qty: '1 lb', aisle: 'Meat & Seafood' },
      { name: 'Baby spinach', qty: '4 cups', aisle: 'Produce' },
      { name: 'Cherry tomatoes', qty: '1 pint', aisle: 'Produce' },
      { name: 'Heavy cream', qty: '1/2 cup', aisle: 'Dairy' },
      { name: 'Grated parmesan cheese', qty: '1/2 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Brown crumbled Italian sausage in a wide skillet and transfer to a bowl.',
      'Sear uncooked potato gnocchi in the drippings with olive oil for 6–7 minutes until golden and crisp on the outside.',
      'Add cherry tomatoes, cream, and spinach until wilted, then return sausage and sprinkle with parmesan.'
    ]
  },
  {
    id: 'rec_cat_homemade_pizza_night',
    title: 'Homemade Margherita & Pepperoni Pizza Night',
    category: 'Pasta & Italian',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '14m',
    servings: 6,
    tags: ['Quick', 'Kid-Friendly'],
    ingredients: [
      { name: 'Fresh pizza dough balls', qty: '2 lb', aisle: 'Bakery' },
      { name: 'Pizza marinara sauce', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Shredded & fresh mozzarella', qty: '16 oz', aisle: 'Dairy' },
      { name: 'Uncured pepperoni slices', qty: '4 oz', aisle: 'Meat & Seafood' },
      { name: 'Fresh basil leaves', qty: '1 bunch', aisle: 'Produce' },
      { name: 'Olive oil', qty: '2 tbsp', aisle: 'Pantry' }
    ],
    steps: [
      'Preheat oven to 475°F with a large baking sheet or pizza stone inside.',
      'Stretch dough onto parchment paper, spread a thin layer of pizza sauce, and let the family customize mozzarella, pepperoni, and basil.',
      'Bake 11–14 minutes until crust blisters and cheese bubbles cleanly.'
    ]
  },
  {
    id: 'rec_cat_sundried_tomato_pesto_pasta',
    title: 'Creamy Sun-Dried Tomato Pesto Pasta',
    category: 'Pasta & Italian',
    rating: 4.8,
    prepTime: '10m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'Vegetarian', 'Kid-Friendly'],
    ingredients: [
      { name: 'Penne or rotini pasta', qty: '1.5 lb', aisle: 'Pantry' },
      { name: 'Basil pesto', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Sun-dried tomatoes', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Heavy cream or half-and-half', qty: '1 cup', aisle: 'Dairy' },
      { name: 'Baby spinach', qty: '3 cups', aisle: 'Produce' },
      { name: 'Grated parmesan cheese', qty: '1/2 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Boil pasta in salted water until al dente, reserving 1/2 cup pasta water.',
      'Warm chopped sun-dried tomatoes and cream gently in a large skillet, then whisk in basil pesto and parmesan.',
      'Fold in drained pasta and baby spinach until wilted, thinning with a splash of pasta water for a glossy sauce.'
    ]
  },

  // =========================================================================
  // 5. MEXICAN & TEX-MEX (8)
  // =========================================================================
  {
    id: 'rec_cat_crispy_chicken_tacos',
    title: 'Crispy Baked Chicken Tacos',
    category: 'Mexican & Tex-Mex',
    rating: 4.9,
    prepTime: '12m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'Kid-Friendly'],
    ingredients: [
      { name: 'Shredded rotisserie chicken', qty: '4 cups', aisle: 'Meat & Seafood' },
      { name: 'Corn tortillas', qty: '14', aisle: 'Bakery' },
      { name: 'Shredded cheddar jack cheese', qty: '2.5 cups', aisle: 'Dairy' },
      { name: 'Salsa', qty: '1 cup', aisle: 'Pantry' },
      { name: 'Avocado', qty: '2', aisle: 'Produce' },
      { name: 'Fresh limes', qty: '2', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 425°F. Mix shredded chicken with salsa, cumin, garlic powder, and a squeeze of lime.',
      'Warm tortillas 20 seconds so they fold without tearing, fill with chicken and cheese, and line up on an oiled sheet pan.',
      'Bake 13–15 minutes until shells are golden and crisp; serve topped with sliced avocado and lime.'
    ]
  },
  {
    id: 'rec_cat_sheet_steak_fajitas',
    title: 'Sheet-Pan Steak & Bell Pepper Fajitas',
    category: 'Mexican & Tex-Mex',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '18m',
    servings: 6,
    tags: ['Sheet Pan', 'Quick', 'High-Protein'],
    ingredients: [
      { name: 'Flank or skirt steak', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Bell peppers', qty: '4', aisle: 'Produce' },
      { name: 'Red or yellow onion', qty: '1', aisle: 'Produce' },
      { name: 'Flour tortillas', qty: '12', aisle: 'Bakery' },
      { name: 'Chili powder, cumin & oregano', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Fresh limes & cilantro', qty: '1 bunch', aisle: 'Produce' },
      { name: 'Sour cream', qty: '1/2 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Preheat oven to 425°F. Slice steak, bell peppers, and onion into thin strips and toss with olive oil and fajita spices on a sheet pan.',
      'Roast 14–16 minutes (and broil 2 minutes at the end) until steak is seared and peppers are tender-charred.',
      'Squeeze fresh lime over the pan and serve in warm tortillas with cilantro and sour cream.'
    ]
  },
  {
    id: 'rec_cat_cheesy_red_enchiladas',
    title: 'Cheesy Red Enchiladas with Shredded Chicken',
    category: 'Mexican & Tex-Mex',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '25m',
    servings: 6,
    tags: ['Comfort Food', 'Kid-Friendly', 'Make-Ahead'],
    ingredients: [
      { name: 'Shredded cooked chicken', qty: '4 cups', aisle: 'Meat & Seafood' },
      { name: 'Red enchilada sauce', qty: '20 oz', aisle: 'Pantry' },
      { name: 'Flour or corn tortillas', qty: '12', aisle: 'Bakery' },
      { name: 'Shredded Monterey Jack & cheddar', qty: '3 cups', aisle: 'Dairy' },
      { name: 'Black beans', qty: '1 can', aisle: 'Pantry' },
      { name: 'Green onions & cilantro', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 375°F. Toss shredded chicken with drained black beans, 1/3 cup enchilada sauce, and half the cheese.',
      'Spread a thin layer of enchilada sauce in a 9x13 dish, roll filling inside tortillas, and lay seam-side down.',
      'Pour remaining sauce over top, scatter remaining cheese evenly, and bake 22–25 minutes until hot and bubbling.'
    ]
  },
  {
    id: 'rec_cat_slow_cooker_carnitas',
    title: 'Slow-Cooker Crispy Pork Carnitas',
    category: 'Mexican & Tex-Mex',
    rating: 5.0,
    prepTime: '15m',
    cookTime: '7h',
    servings: 6,
    tags: ['Slow Cooker', 'High-Protein', 'Make-Ahead'],
    ingredients: [
      { name: 'Pork shoulder (pork butt)', qty: '3.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Fresh oranges', qty: '2', aisle: 'Produce' },
      { name: 'Fresh limes', qty: '2', aisle: 'Produce' },
      { name: 'Garlic cloves', qty: '6', aisle: 'Produce' },
      { name: 'Corn tortillas', qty: '16', aisle: 'Bakery' },
      { name: 'Onion & cilantro', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Rub pork shoulder with cumin, oregano, salt, and pepper; place in the slow cooker with halved onion, smashed garlic, orange juice, and lime juice.',
      'Cook on Low 7–8 hours until effortlessly tender, then shred meat cleanly.',
      'Broil shredded pork on a sheet pan brushed with cooking juices for 5–6 minutes until crispy edges form; serve in warm tortillas.'
    ]
  },
  {
    id: 'rec_cat_beef_burrito_bowls',
    title: 'Loaded Ground Beef Burrito Bowls',
    category: 'Mexican & Tex-Mex',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '20m',
    servings: 6,
    tags: ['Quick', 'Kid-Friendly', 'Healthy'],
    ingredients: [
      { name: 'Lean ground beef', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Long-grain or cilantro lime rice', qty: '2 cups', aisle: 'Pantry' },
      { name: 'Black beans', qty: '1 can', aisle: 'Pantry' },
      { name: 'Sweet corn kernels', qty: '1.5 cups', aisle: 'Frozen' },
      { name: 'Shredded cheddar cheese', qty: '1.5 cups', aisle: 'Dairy' },
      { name: 'Tomatoes, avocado & lime', qty: '2', aisle: 'Produce' }
    ],
    steps: [
      'Simmer rice with a pinch of salt, then fluff with chopped cilantro and lime juice.',
      'Brown ground beef with taco seasoning, garlic powder, and 1/3 cup water until coated.',
      'Serve build-your-own bowls layered with rice, taco beef, black beans, warm corn, diced tomato, cheese, and avocado.'
    ]
  },
  {
    id: 'rec_cat_salsa_verde_tacos',
    title: 'Slow-Cooker Salsa Verde Chicken Tacos',
    category: 'Mexican & Tex-Mex',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '4h',
    servings: 6,
    tags: ['Slow Cooker', 'Healthy', 'Kid-Friendly'],
    ingredients: [
      { name: 'Boneless skinless chicken thighs or breasts', qty: '2.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Salsa verde (tomatillo salsa)', qty: '16 oz jar', aisle: 'Pantry' },
      { name: 'Corn or flour tortillas', qty: '14', aisle: 'Bakery' },
      { name: 'Queso fresco or mozzarella cheese', qty: '6 oz', aisle: 'Dairy' },
      { name: 'Cilantro & limes', qty: '1 bunch', aisle: 'Produce' },
      { name: 'Cumin', qty: '1 tsp', aisle: 'Pantry' }
    ],
    steps: [
      'Place chicken in the slow cooker, season with cumin, garlic, and salt, and pour in the jar of salsa verde.',
      'Cook on High 3.5–4 hours or Low 6 hours until tender, then shred directly into the salsa verde juices.',
      'Spoon juicy chicken into warm tortillas and top with crumbled cheese, cilantro, and lime.'
    ]
  },
  {
    id: 'rec_cat_black_bean_quesadillas',
    title: 'Loaded Black Bean & Cheese Quesadillas',
    category: 'Mexican & Tex-Mex',
    rating: 4.8,
    prepTime: '10m',
    cookTime: '10m',
    servings: 6,
    tags: ['Quick', 'Vegetarian', 'Kid-Friendly'],
    ingredients: [
      { name: 'Large flour tortillas', qty: '8', aisle: 'Bakery' },
      { name: 'Black beans', qty: '2 cans', aisle: 'Pantry' },
      { name: 'Bell pepper', qty: '1', aisle: 'Produce' },
      { name: 'Shredded Mexican blend cheese', qty: '3 cups', aisle: 'Dairy' },
      { name: 'Sweet corn kernels', qty: '1 cup', aisle: 'Frozen' },
      { name: 'Salsa & sour cream', qty: '1 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Toss drained black beans, corn, finely diced bell pepper, and taco seasoning in a bowl.',
      'Fill half of each tortilla with cheese and bean mixture, fold over, and toast in a lightly oiled skillet 2–3 minutes per side.',
      'Slice into crispy wedges and serve with salsa and sour cream for dipping.'
    ]
  },
  {
    id: 'rec_cat_beef_taco_skillet',
    title: 'One-Pot Cheesy Beef Taco Rice Skillet',
    category: 'Mexican & Tex-Mex',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '22m',
    servings: 6,
    tags: ['One-Pot', 'Quick', 'Kid-Friendly'],
    ingredients: [
      { name: 'Lean ground beef', qty: '1.5 lb', aisle: 'Meat & Seafood' },
      { name: 'White jasmine or long-grain rice', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Beef broth', qty: '2.5 cups', aisle: 'Pantry' },
      { name: 'Salsa or diced tomatoes', qty: '1 cup', aisle: 'Pantry' },
      { name: 'Shredded cheddar cheese', qty: '1.5 cups', aisle: 'Dairy' },
      { name: 'Bell pepper & onion', qty: '2', aisle: 'Produce' }
    ],
    steps: [
      'Brown ground beef with diced onion and bell pepper in a deep skillet; drain excess fat.',
      'Stir in taco seasoning, uncooked rice, salsa, and beef broth; cover and simmer on low for 15–17 minutes until rice is tender.',
      'Scatter shredded cheddar over top, cover 2 minutes to melt, and garnish with crushed tortilla chips or green onions.'
    ]
  },

  // =========================================================================
  // 6. ASIAN & STIR-FRY (7)
  // =========================================================================
  {
    id: 'rec_cat_teriyaki_beef_broccoli',
    title: 'Teriyaki Beef & Broccoli Rice Bowls',
    category: 'Asian & Stir-Fry',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'Kid-Friendly', 'One-Pot'],
    ingredients: [
      { name: 'Flank steak or ground beef', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Broccoli florets', qty: '5 cups', aisle: 'Produce' },
      { name: 'Jasmine rice', qty: '2 cups', aisle: 'Pantry' },
      { name: 'Soy sauce', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Brown sugar or honey', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Garlic & fresh ginger', qty: '1 piece', aisle: 'Produce' },
      { name: 'Green onions', qty: '4', aisle: 'Produce' }
    ],
    steps: [
      'Start steaming jasmine rice. Whisk soy sauce, brown sugar, minced garlic, grated ginger, cornstarch, and 1/3 cup water.',
      'Sear beef in a screaming hot wok or skillet until browned; add broccoli florets with a splash of water and steam 3 minutes until bright green.',
      'Pour in teriyaki sauce and stir 2 minutes until glossy and thick; serve over rice topped with green onions.'
    ]
  },
  {
    id: 'rec_cat_crispy_orange_chicken',
    title: 'Better-Than-Takeout Crispy Orange Chicken',
    category: 'Asian & Stir-Fry',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '20m',
    servings: 6,
    tags: ['Kid-Friendly', 'Comfort Food'],
    ingredients: [
      { name: 'Boneless skinless chicken thighs or breasts', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Fresh oranges', qty: '2', aisle: 'Produce' },
      { name: 'Soy sauce', qty: '1/3 cup', aisle: 'Pantry' },
      { name: 'Brown sugar & rice vinegar', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Cornstarch', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Eggs', qty: '2', aisle: 'Dairy' },
      { name: 'Jasmine rice', qty: '2 cups', aisle: 'Pantry' }
    ],
    steps: [
      'Toss bite-sized chicken in beaten egg and coat in cornstarch, then pan-fry until crisp and golden.',
      'Simmer fresh orange juice, orange zest, soy sauce, brown sugar, rice vinegar, garlic, and ginger with a cornstarch slurry until syrupy.',
      'Toss crispy chicken pieces in the orange glaze right before serving alongside jasmine rice.'
    ]
  },
  {
    id: 'rec_cat_korean_beef_bowls',
    title: '15-Minute Korean Ground Beef Bowls',
    category: 'Asian & Stir-Fry',
    rating: 4.9,
    prepTime: '5m',
    cookTime: '12m',
    servings: 6,
    tags: ['Quick', 'High-Protein', 'Kid-Friendly'],
    ingredients: [
      { name: 'Lean ground beef', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Jasmine rice', qty: '2 cups', aisle: 'Pantry' },
      { name: 'Soy sauce', qty: '1/3 cup', aisle: 'Pantry' },
      { name: 'Brown sugar', qty: '1/4 cup', aisle: 'Pantry' },
      { name: 'Sesame oil', qty: '1 tbsp', aisle: 'Pantry' },
      { name: 'Garlic, ginger & cucumbers', qty: '1 bunch', aisle: 'Produce' },
      { name: 'Green onions', qty: '4', aisle: 'Produce' }
    ],
    steps: [
      'Cook jasmine rice while browning ground beef with minced garlic and grated ginger in a large skillet.',
      'Whisk soy sauce, brown sugar, and sesame oil together, pour over the beef, and simmer 3 minutes until caramelized.',
      'Serve over warm rice topped with sliced cucumber, green onions, and sesame seeds.'
    ]
  },
  {
    id: 'rec_cat_chicken_fried_rice',
    title: 'Chicken & Vegetable Fried Rice',
    category: 'Asian & Stir-Fry',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'One-Pot', 'Kid-Friendly'],
    ingredients: [
      { name: 'Diced chicken breast', qty: '1.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Cooked cold jasmine rice', qty: '5 cups', aisle: 'Pantry' },
      { name: 'Frozen peas and carrots', qty: '1.5 cups', aisle: 'Frozen' },
      { name: 'Eggs', qty: '3', aisle: 'Dairy' },
      { name: 'Soy sauce', qty: '1/3 cup', aisle: 'Pantry' },
      { name: 'Sesame oil', qty: '1 tbsp', aisle: 'Pantry' },
      { name: 'Green onions & garlic', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Sear seasoned diced chicken in a wide skillet or wok until cooked through; push aside and scramble beaten eggs cleanly.',
      'Add minced garlic, peas and carrots, and chilled cooked rice, tossing over high heat so grains crisp slightly.',
      'Drizzle with soy sauce and toasted sesame oil, stir vigorously for 2 minutes, and finish with chopped green onions.'
    ]
  },
  {
    id: 'rec_cat_thai_red_curry',
    title: 'Creamy Thai Red Curry with Chicken & Veggies',
    category: 'Asian & Stir-Fry',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '20m',
    servings: 6,
    tags: ['One-Pot', 'Healthy'],
    ingredients: [
      { name: 'Sliced chicken breast or thighs', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Full-fat coconut milk', qty: '2 cans', aisle: 'Pantry' },
      { name: 'Thai red curry paste', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Bell peppers & snap peas', qty: '4 cups', aisle: 'Produce' },
      { name: 'Fresh ginger & garlic', qty: '1 piece', aisle: 'Produce' },
      { name: 'Jasmine rice', qty: '2 cups', aisle: 'Pantry' },
      { name: 'Fresh lime & basil', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Saute garlic, ginger, and red curry paste in oil for 1 minute until fragrant while steaming rice.',
      'Whisk in coconut milk and a splash of soy sauce or brown sugar; add sliced chicken and simmer gently for 8 minutes.',
      'Add sliced bell peppers and snap peas for 4 minutes until crisp-tender, then squeeze fresh lime juice over top.'
    ]
  },
  {
    id: 'rec_cat_sesame_garlic_noodles',
    title: 'Sesame Garlic Chicken Noodle Stir-Fry',
    category: 'Asian & Stir-Fry',
    rating: 4.8,
    prepTime: '10m',
    cookTime: '15m',
    servings: 6,
    tags: ['Quick', 'One-Pot', 'Kid-Friendly'],
    ingredients: [
      { name: 'Sliced chicken thighs or breasts', qty: '1.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Ramen or lo mein noodles', qty: '16 oz', aisle: 'Pantry' },
      { name: 'Shredded carrots & snow peas', qty: '3 cups', aisle: 'Produce' },
      { name: 'Soy sauce & honey', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Sesame oil', qty: '2 tbsp', aisle: 'Pantry' },
      { name: 'Garlic cloves', qty: '4', aisle: 'Produce' }
    ],
    steps: [
      'Boil noodles according to package instructions and drain; whisk soy sauce, honey, sesame oil, and minced garlic.',
      'Sear chicken strips in a hot wok until cooked through, then toss in shredded carrots and snow peas for 2 minutes.',
      'Add drained noodles and sauce, tossing vigorously until every strand is coated and glossy.'
    ]
  },
  {
    id: 'rec_cat_honey_sriracha_meatballs',
    title: 'Honey Sriracha Glazed Chicken Meatball Bowls',
    category: 'Asian & Stir-Fry',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '20m',
    servings: 6,
    tags: ['Sheet Pan', 'High-Protein', 'Healthy'],
    ingredients: [
      { name: 'Ground chicken or turkey', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Panko breadcrumbs', qty: '3/4 cup', aisle: 'Pantry' },
      { name: 'Honey & soy sauce', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Sriracha chili sauce', qty: '2 tbsp', aisle: 'Pantry' },
      { name: 'Edamame & cucumbers', qty: '2 cups', aisle: 'Frozen' },
      { name: 'Jasmine rice', qty: '2 cups', aisle: 'Pantry' },
      { name: 'Green onions & egg', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Mix ground chicken, panko, beaten egg, garlic, and ginger; roll into meatballs and bake at 400°F for 16–18 minutes.',
      'Warm honey, soy sauce, and sriracha (adjust spice for kids) in a saucepan until bubbling.',
      'Brush or toss baked meatballs in glaze and serve over rice with edamame and sliced cucumber.'
    ]
  },

  // =========================================================================
  // 7. SOUPS, STEWS & CHILI (6)
  // =========================================================================
  {
    id: 'rec_cat_beef_bean_chili',
    title: 'Classic Award-Winning Beef & Bean Chili',
    category: 'Soups, Stews & Chili',
    rating: 5.0,
    prepTime: '15m',
    cookTime: '45m',
    servings: 8,
    tags: ['One-Pot', 'Comfort Food', 'Make-Ahead'],
    ingredients: [
      { name: 'Ground beef', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Kidney & pinto beans', qty: '3 cans', aisle: 'Pantry' },
      { name: 'Crushed & diced tomatoes', qty: '2 cans', aisle: 'Pantry' },
      { name: 'Yellow onion & bell pepper', qty: '2', aisle: 'Produce' },
      { name: 'Beef broth', qty: '2 cups', aisle: 'Pantry' },
      { name: 'Chili powder & cumin', qty: '4 tbsp', aisle: 'Pantry' },
      { name: 'Shredded cheddar & sour cream', qty: '2 cups', aisle: 'Dairy' }
    ],
    steps: [
      'Brown ground beef with diced onion, bell pepper, and garlic in a large Dutch oven.',
      'Stir in chili powder, cumin, smoked paprika, tomato paste, crushed tomatoes, beans, and beef broth.',
      'Simmer uncovered 30–40 minutes until thick and deeply flavorful; serve with cheddar, sour cream, and cornbread.'
    ]
  },
  {
    id: 'rec_cat_chicken_wild_rice_soup',
    title: 'Creamy Chicken & Wild Rice Soup',
    category: 'Soups, Stews & Chili',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '35m',
    servings: 6,
    tags: ['One-Pot', 'Comfort Food'],
    ingredients: [
      { name: 'Chicken breasts', qty: '1.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Wild rice blend', qty: '1 cup', aisle: 'Pantry' },
      { name: 'Carrots, celery & onion', qty: '3 cups', aisle: 'Produce' },
      { name: 'Chicken broth', qty: '6 cups', aisle: 'Pantry' },
      { name: 'Heavy cream or half-and-half', qty: '1 cup', aisle: 'Dairy' },
      { name: 'Butter & flour', qty: '1/2 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Saute diced carrots, celery, onion, and garlic in butter for 5 minutes in a soup pot.',
      'Add chicken broth, whole chicken breasts, wild rice blend, thyme, and bay leaf; simmer 25 minutes until rice pops tender.',
      'Shred the cooked chicken back in, stir in a quick flour-cream thickener, and warm 5 minutes until velvety.'
    ]
  },
  {
    id: 'rec_cat_zuppa_toscana',
    title: 'Zuppa Toscana (Sausage, Potato & Kale Soup)',
    category: 'Soups, Stews & Chili',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '30m',
    servings: 6,
    tags: ['One-Pot', 'Comfort Food'],
    ingredients: [
      { name: 'Italian pork sausage', qty: '1.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Russet or Yukon potatoes', qty: '2 lb', aisle: 'Produce' },
      { name: 'Fresh kale', qty: '1 bunch', aisle: 'Produce' },
      { name: 'Chicken broth', qty: '6 cups', aisle: 'Pantry' },
      { name: 'Heavy cream', qty: '1 cup', aisle: 'Dairy' },
      { name: 'Yellow onion & garlic', qty: '1', aisle: 'Produce' },
      { name: 'Grated parmesan cheese', qty: '1/2 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Brown crumbled Italian sausage in a large pot, then saute diced onion and garlic until soft.',
      'Pour in chicken broth and thinly sliced potatoes; boil gently 15 minutes until potatoes are fork-tender.',
      'Stir in chopped kale and heavy cream for 4 minutes until greens wilt, then ladle out with grated parmesan.'
    ]
  },
  {
    id: 'rec_cat_white_chicken_chili',
    title: 'Slow-Cooker White Chicken Chili',
    category: 'Soups, Stews & Chili',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '5h',
    servings: 6,
    tags: ['Slow Cooker', 'High-Protein', 'Healthy'],
    ingredients: [
      { name: 'Boneless skinless chicken breasts', qty: '2 lb', aisle: 'Meat & Seafood' },
      { name: 'Great northern white beans', qty: '2 cans', aisle: 'Pantry' },
      { name: 'Green chiles & chicken broth', qty: '4 cups', aisle: 'Pantry' },
      { name: 'Sweet corn', qty: '1.5 cups', aisle: 'Frozen' },
      { name: 'Cream cheese', qty: '4 oz', aisle: 'Dairy' },
      { name: 'Montery Jack cheese & cilantro', qty: '1 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Add chicken breasts, drained white beans, canned green chiles, onion, garlic, cumin, oregano, and chicken broth to the slow cooker.',
      'Cook on Low 5–6 hours or High 3.5 hours, remove chicken to shred, and return to the pot with corn and cubed cream cheese.',
      'Stir 15 minutes until creamy and serve with Monterey Jack cheese, avocado, and tortilla strips.'
    ]
  },
  {
    id: 'rec_cat_tomato_basil_soup',
    title: 'Roasted Tomato Basil Soup & Grilled Cheese',
    category: 'Soups, Stews & Chili',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '30m',
    servings: 6,
    tags: ['Vegetarian', 'Comfort Food', 'Kid-Friendly'],
    ingredients: [
      { name: 'Whole San Marzano peeled tomatoes', qty: '2 cans', aisle: 'Pantry' },
      { name: 'Vegetable or chicken broth', qty: '2 cups', aisle: 'Pantry' },
      { name: 'Sourdough or artisan bread', qty: '1 loaf', aisle: 'Bakery' },
      { name: 'Sharp cheddar & gouda slices', qty: '12 slices', aisle: 'Dairy' },
      { name: 'Fresh basil leaves', qty: '1 cup', aisle: 'Produce' },
      { name: 'Heavy cream & butter', qty: '1/2 cup', aisle: 'Dairy' }
    ],
    steps: [
      'Saute onion, carrots, and garlic in butter, then add crushed tomatoes and broth; simmer 20 minutes.',
      'Stir in fresh basil leaves and blend smooth with an immersion blender, finishing with a splash of heavy cream.',
      'Toast buttered sourdough grilled cheese sandwiches in a skillet until golden and serve hot for dipping.'
    ]
  },
  {
    id: 'rec_cat_slow_cooker_beef_stew',
    title: 'Hearty Slow-Cooker Beef Stew',
    category: 'Soups, Stews & Chili',
    rating: 4.9,
    prepTime: '20m',
    cookTime: '7h',
    servings: 6,
    tags: ['Slow Cooker', 'Comfort Food', 'Make-Ahead'],
    ingredients: [
      { name: 'Beef chuck stew meat', qty: '2.5 lb', aisle: 'Meat & Seafood' },
      { name: 'Yukon potatoes, carrots & celery', qty: '2.5 lb', aisle: 'Produce' },
      { name: 'Beef broth', qty: '3.5 cups', aisle: 'Pantry' },
      { name: 'Tomato paste', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'All-purpose flour', qty: '1/4 cup', aisle: 'Pantry' },
      { name: 'Frozen sweet peas', qty: '1 cup', aisle: 'Frozen' },
      { name: 'Garlic & fresh thyme', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Toss beef cubes in flour, salt, and pepper, then sear briefly in oil for rich flavor before transferring to the slow cooker.',
      'Add chopped potatoes, carrots, celery, onion, garlic, thyme, tomato paste, Worcestershire, and beef broth.',
      'Cook on Low 7–8 hours until beef and vegetables are melt-in-your-mouth tender; stir in peas for the final 10 minutes.'
    ]
  },

  // =========================================================================
  // 8. VEGETARIAN & GRAIN BOWLS (6)
  // =========================================================================
  {
    id: 'rec_cat_mediterranean_falafel_bowls',
    title: 'Mediterranean Falafel & Tzatziki Bowls',
    category: 'Vegetarian & Grain Bowls',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '20m',
    servings: 6,
    tags: ['Vegetarian', 'Healthy'],
    ingredients: [
      { name: 'Frozen or fresh falafel', qty: '18 pieces', aisle: 'Frozen' },
      { name: 'Quinoa or brown rice', qty: '2 cups', aisle: 'Pantry' },
      { name: 'Cucumber, cherry tomatoes & greens', qty: '5 cups', aisle: 'Produce' },
      { name: 'Hummus', qty: '1 cup', aisle: 'Dairy' },
      { name: 'Crumbled feta cheese', qty: '4 oz', aisle: 'Dairy' },
      { name: 'Greek yogurt & lemon', qty: '1 cup', aisle: 'Dairy' },
      { name: 'Warm pita bread', qty: '6', aisle: 'Bakery' }
    ],
    steps: [
      'Bake falafel crisp at 400°F while simmering quinoa or rice.',
      'Dice cucumbers and cherry tomatoes and stir up quick lemon garlic yogurt tzatziki.',
      'Assemble vibrant bowls with grains, greens, crispy falafel, hummus, feta, tzatziki, and warm pita wedges.'
    ]
  },
  {
    id: 'rec_cat_roasted_chickpea_sweet_potato',
    title: 'Crispy Roasted Chickpea & Sweet Potato Bowls',
    category: 'Vegetarian & Grain Bowls',
    rating: 4.9,
    prepTime: '15m',
    cookTime: '25m',
    servings: 6,
    tags: ['Sheet Pan', 'Vegetarian', 'Healthy'],
    ingredients: [
      { name: 'Chickpeas (garbanzo beans)', qty: '2 cans', aisle: 'Pantry' },
      { name: 'Sweet potatoes', qty: '2 lb', aisle: 'Produce' },
      { name: 'Baby kale or spinach', qty: '5 cups', aisle: 'Produce' },
      { name: 'Quinoa', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Tahini or honey mustard dressing', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Avocado', qty: '2', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 425°F. Toss cubed sweet potatoes and drained chickpeas with olive oil, cumin, smoked paprika, and garlic powder.',
      'Roast on a sheet pan 25 minutes until chickpeas crunch and sweet potatoes caramelize while cooking quinoa.',
      'Layer quinoa, massaged kale, warm chickpeas, roasted sweet potatoes, sliced avocado, and dressing.'
    ]
  },
  {
    id: 'rec_cat_spinach_mushroom_enchilada',
    title: 'Creamy Spinach & Mushroom Enchilada Bake',
    category: 'Vegetarian & Grain Bowls',
    rating: 4.8,
    prepTime: '15m',
    cookTime: '25m',
    servings: 6,
    tags: ['Vegetarian', 'Comfort Food', 'Make-Ahead'],
    ingredients: [
      { name: 'Cremini mushrooms', qty: '1 lb', aisle: 'Produce' },
      { name: 'Fresh baby spinach', qty: '6 cups', aisle: 'Produce' },
      { name: 'Black beans', qty: '1 can', aisle: 'Pantry' },
      { name: 'Green or red enchilada sauce', qty: '16 oz', aisle: 'Pantry' },
      { name: 'Corn or flour tortillas', qty: '12', aisle: 'Bakery' },
      { name: 'Shredded Monterey Jack cheese', qty: '2.5 cups', aisle: 'Dairy' }
    ],
    steps: [
      'Saute sliced mushrooms, onion, and garlic until browned, then wilt spinach cleanly and fold in drained black beans.',
      'Roll veggie filling into tortillas with a handful of cheese inside a 9x13 dish coated with enchilada sauce.',
      'Pour remaining sauce and cheese on top and bake at 375°F for 22–25 minutes until bubbling.'
    ]
  },
  {
    id: 'rec_cat_caprese_flatbreads',
    title: 'Caprese Pesto Flatbread Pizzas',
    category: 'Vegetarian & Grain Bowls',
    rating: 4.9,
    prepTime: '10m',
    cookTime: '12m',
    servings: 6,
    tags: ['Quick', 'Vegetarian', 'Kid-Friendly'],
    ingredients: [
      { name: 'Artisan flatbreads or naan', qty: '6', aisle: 'Bakery' },
      { name: 'Basil pesto', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Fresh mozzarella slices', qty: '12 oz', aisle: 'Dairy' },
      { name: 'Cherry or Roma tomatoes', qty: '2 cups', aisle: 'Produce' },
      { name: 'Balsamic glaze', qty: '1/4 cup', aisle: 'Pantry' },
      { name: 'Fresh basil leaves', qty: '1 bunch', aisle: 'Produce' }
    ],
    steps: [
      'Preheat oven to 425°F and arrange flatbreads or naan directly on large baking sheets.',
      'Spread each flatbread with basil pesto, layer slices of fresh mozzarella and halved cherry tomatoes.',
      'Bake 10–12 minutes until edges are crisp and cheese melts, then finish with fresh basil and balsamic glaze drizzle.'
    ]
  },
  {
    id: 'rec_cat_peanut_tofu_stirfry',
    title: 'Crispy Peanut Tofu & Broccoli Stir-Fry',
    category: 'Vegetarian & Grain Bowls',
    rating: 4.8,
    prepTime: '15m',
    cookTime: '20m',
    servings: 6,
    tags: ['Vegetarian', 'Healthy', 'One-Pot'],
    ingredients: [
      { name: 'Extra-firm tofu', qty: '2 blocks', aisle: 'Produce' },
      { name: 'Broccoli florets & bell peppers', qty: '5 cups', aisle: 'Produce' },
      { name: 'Creamy peanut butter', qty: '1/3 cup', aisle: 'Pantry' },
      { name: 'Soy sauce & maple syrup', qty: '1/2 cup', aisle: 'Pantry' },
      { name: 'Cornstarch', qty: '3 tbsp', aisle: 'Pantry' },
      { name: 'Jasmine rice', qty: '2 cups', aisle: 'Pantry' }
    ],
    steps: [
      'Press and cube tofu, toss with cornstarch and soy sauce, and pan-sear or bake until crispy golden.',
      'Whisk peanut butter, soy sauce, maple syrup, lime juice, garlic, and warm water into a silky peanut sauce.',
      'Stir-fry broccoli and bell peppers until crisp-tender, toss with crispy tofu and peanut sauce, and serve over rice.'
    ]
  },
  {
    id: 'rec_cat_stuffed_bell_peppers',
    title: 'Stuffed Bell Peppers with Quinoa & Black Beans',
    category: 'Vegetarian & Grain Bowls',
    rating: 4.8,
    prepTime: '15m',
    cookTime: '35m',
    servings: 6,
    tags: ['Vegetarian', 'Healthy', 'Make-Ahead'],
    ingredients: [
      { name: 'Large bell peppers', qty: '6', aisle: 'Produce' },
      { name: 'Quinoa', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Black beans', qty: '2 cans', aisle: 'Pantry' },
      { name: 'Sweet corn', qty: '1 cup', aisle: 'Frozen' },
      { name: 'Salsa or diced tomatoes', qty: '1.5 cups', aisle: 'Pantry' },
      { name: 'Shredded Mexican cheddar cheese', qty: '2 cups', aisle: 'Dairy' }
    ],
    steps: [
      'Preheat oven to 375°F. Halve bell peppers (or cut tops off) and place upright in a baking dish.',
      'Mix cooked quinoa with black beans, corn, salsa, cumin, chili powder, garlic, and half the shredded cheese.',
      'Pack mixture into the bell peppers, cover with foil and bake 30 minutes, then uncover, add remaining cheese, and bake 5 minutes until melted.'
    ]
  }
];
