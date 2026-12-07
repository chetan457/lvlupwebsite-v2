/**
 * The business details, feeding the visible pages, the structured data and the
 * sitemap from one place so nothing can drift out of sync.
 *
 * Confirmed: the address, the phone number, the domain and the Instagram handle.
 * Still to confirm before the site is indexed, each marked TO CONFIRM below: the
 * email — and the opening hours in content/hours.ts,
 * which are still guesses. A placeholder is left as an obvious placeholder
 * rather than dressed up as real.
 */

export const site = {
  name: 'LvlUp',
  legalName: 'LvlUp Gaming Lounge',
  tagline: 'PlayStation 5 by the hour',

  /**
   * Both strings below carry the price figures by hand, because meta text
   * has to read as a sentence rather than as an interpolation. It has to match
   * `cheapestHour` in content/pricing.ts — change the rate card and change these.
   * `shortDescription` is not rendered anywhere yet; it is here for the day a
   * card or a share sheet needs the tagline-length version.
   */
  description:
    'A PS5 lounge in Nadiad, Gujarat. Big screens, controllers cleaned between sessions. ₹150 an hour for one player, ₹250 for two, ₹350 for three, ₹450 for four — one bill for the bay.',
  shortDescription: 'PS5 by the hour in Nadiad, Gujarat. From ₹150.',

  /** The live domain. Canonicals, OG tags and the sitemap are built from it. */
  url: 'https://lvlupzone.in',

  phone: '+918401665488',
  phoneDisplay: '+91 84016 65488',
  whatsapp: '918401665488',
  /** TO CONFIRM. Null, not a made-up address: a dead mailbox in the structured
   * data sends enquiries nowhere, and WhatsApp is the booking channel anyway. */
  email: null as string | null,

  /*
   * From the lease dated 17/09/2026: offices 332-333, third floor, Nadiad Nexus-I,
   * 640 sq ft, taken for 11 months from 15/10/2026. TO CONFIRM before launch:
   * the road Nexus-I stands on, the building's own PIN (387001 is the one on the
   * lease's Nadiad address).
   */
  address: {
    line1: 'Office 332–333, Third floor',
    line2: 'Nadiad Nexus-I',
    locality: 'Nadiad Nexus-I',
    city: 'Nadiad',
    region: 'Gujarat',
    postalCode: '387001',
    country: 'IN',
  },

  landmark: 'Third floor of Nadiad Nexus-I',
  transit: 'Lift to the third floor, offices 332–333',
  /**
   * The pin on the lounge's own Google Business listing ("LVLUP | Gaming
   * lounge", place id below), read 2026-12-04. Moving the pin on Google means
   * changing it here too.
   */
  geo: { lat: 22.6727746, lng: 72.8844947 } as { lat: number; lng: number } | null,
  /** Opens the listing itself (reviews, photos, directions), not a text search. */
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=LVLUP%20%7C%20Gaming%20lounge&query_place_id=ChIJ9fi-wYlbXjkRNAenvIfl2JQ',

  /** Confirmed by the owner, 2026-11-18. */
  instagram: 'https://www.instagram.com/lvluplounge41/',
  instagramHandle: '@lvluplounge41',

  /**
   * Null until Google shows one. It used to read 4.7 from 23 reviews, which was
   * invented; it drove both the hero stat and the AggregateRating markup. Set it
   * from the real Google figure at the same time as filling content/reviews.ts.
   */
  rating: null as { value: number; count: number } | null,

  /**
   * The Google Business listing "LVLUP | Gaming lounge", read from the owner's
   * share link on 2026-12-04 (kgmid /g/11p2dm_zwx, feature id
   * 0x395e5b89c1bef8f5:0x94d8e587bca70734). `googleReviewUrl` opens Google's own
   * "write a review" box; Google offers no way to fill in its text or stars.
   * `googleReviewAppUrl` is the listing's Maps page on its reviews tab: phones
   * hand it to the Google Maps app (signed in, "Rate and review" on top), where
   * the writereview link would stay in the browser.
   */
  googlePlaceId: 'ChIJ9fi-wYlbXjkRNAenvIfl2JQ',
  googleReviewUrl: 'https://search.google.com/local/writereview?placeid=ChIJ9fi-wYlbXjkRNAenvIfl2JQ',
  googleReviewAppUrl:
    'https://www.google.com/maps/place/LVLUP+%7C+Gaming+lounge/@22.6727746,72.8819198,17z/data=!4m8!3m7!1s0x395e5b89c1bef8f5:0x94d8e587bca70734!8m2!3d22.6727746!4d72.8844947!9m1!1b1!16s%2Fg%2F11p2dm_zwx',
  priceRange: '₹₹',
  currency: 'INR',

  /** Four bean bags to a bay, three bays. */
  seats: 12,
  bays: 3,
} as const;

/**
 * The embedded map, or null.
 *
 * Only built once `site.geo` holds the real pin. An embed driven by a text
 * search would centre on whatever Google decides "Nadiad Nexus-I" means, and a
 * map showing the wrong building is worse than no map at all — so until the pin
 * is known the page shows the address and a Maps link instead.
 */
export const mapEmbedUrl: string | null = site.geo
  ? `https://maps.google.com/maps?q=${site.geo.lat},${site.geo.lng}&z=17&output=embed`
  : null;

export const addressLines = [
  site.address.line1,
  `${site.address.line2}, ${site.address.city} ${site.address.postalCode}`,
];

/** Prefills the booking conversation rather than dumping the visitor into an empty chat. */
export function whatsappLink(message: string): string {
  return `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(message)}`;
}

export const bookingMessage = `Hi ${site.name}, I'd like to book a bay. `;
export const partyMessage = `Hi ${site.name}, I'd like to ask about booking the whole lounge. `;
