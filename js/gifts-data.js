/* Happy Hill Christmas gifts: catalogue, bundles and "added together" pairings.
   Prices and quantities here are what the page shows first; when the Apps Script backend is connected it sends the
   current needs and what is already pledged, and those win (see GIFT_ITEMS in apps-script/Code.gs, keep both in step). */
(function () {
  'use strict';
  window.HH_GIFTS = {
    campaign: 'Happy Hill Christmas 2026',
    buffer: 1.5,          // pledges are open up to need x 1.5, because some pledges never complete; keep equal to GIFT_BUFFER in Code.gs
    contactEmail: 'dcipclt@gmail.com',
    cats: [
      { id: 'sports', label: 'Sports' },
      { id: 'play', label: 'Play and learn' },
      { id: 'wheels', label: 'Bicycles' },
      { id: 'home', label: 'For the homes' }
    ],
    items: [
      { id: 'boots', name: 'Sports boots', unit: '1 pair', cat: 'sports', price: 750, need: 1, art: 'boots',
        why: 'A pair of their own that fits, for the ground, the race and the match.', tag: 'Most wished' },
      { id: 'football', name: 'Football', unit: 'each', cat: 'sports', price: 340, need: 2, art: 'football',
        why: 'One ball, a whole evening of shouting, laughing and teams.' },
      { id: 'pump', name: 'Air pump', unit: '1 pump', cat: 'sports', price: 280, need: 1, art: 'pump',
        why: 'Keeps every ball and every bicycle ready to go.' },
      { id: 'jigsaw-boards', name: 'Jigsaw set, four boards', unit: '1 set', cat: 'play', price: 180, need: 1, art: 'jigsawBoards',
        why: 'Quiet, clever play for rainy days and quiet evenings.' },
      { id: 'jigsaw-cards', name: 'Jigsaw set, four cards', unit: '1 set', cat: 'play', price: 289, need: 1, art: 'jigsawCards',
        why: 'Pictures to piece together, one at a time, together.' },
      { id: 'bicycle-small', name: 'Bicycle, small', unit: '1 bicycle', cat: 'wheels', price: 4000, need: 1, share: true, art: 'bikeSmall',
        why: 'The first ride, the first wind in the face.', tag: 'Big gift' },
      { id: 'bicycle-big', name: 'Bicycle, big', unit: 'each', cat: 'wheels', price: 6000, need: 2, share: true, art: 'bikeBig',
        why: 'For the older children, a way out of the gate and into the day.', tag: 'Big gift' },
      { id: 'water-filter', name: 'Water filter', unit: '1 unit', cat: 'home', price: 7600, need: 1, share: true, art: 'filter',
        why: 'Clean drinking water for every child in the home, every day.', tag: 'For the whole home' }
    ],
    /* "Added together": how strongly two gifts go with each other (0 to 3). The basket suggests the best unmet ones. */
    pairs: [
      ['boots', 'football', 3], ['football', 'pump', 3], ['boots', 'pump', 2],
      ['jigsaw-boards', 'jigsaw-cards', 3], ['bicycle-small', 'bicycle-big', 2],
      ['bicycle-small', 'pump', 2], ['bicycle-big', 'pump', 2], ['football', 'jigsaw-boards', 1],
      ['football', 'jigsaw-cards', 1], ['boots', 'bicycle-big', 1], ['water-filter', 'pump', 0]
    ],
    bundles: [
      { id: 'sports-kit', name: 'Sports kit', blurb: 'Boots, a football and a pump', items: ['boots', 'football', 'pump'], art: 'football' },
      { id: 'mind-kit', name: 'Puzzle pair', blurb: 'Both jigsaw sets', items: ['jigsaw-boards', 'jigsaw-cards'], art: 'jigsawBoards' },
      { id: 'ride-kit', name: 'Wheels for all', blurb: 'A small and a big bicycle', items: ['bicycle-small', 'bicycle-big'], art: 'bikeBig' }
    ],
    /* Gifts bought on Amazon: they are bought, delivered and tracked on Amazon itself; here they only show as thumbnails
       linking out. Fill in as { name, price, img, url } (img: a link to the product picture). The section stays hidden while empty. */
    amazon: { wishlistUrl: '', items: [] }
  };
})();
