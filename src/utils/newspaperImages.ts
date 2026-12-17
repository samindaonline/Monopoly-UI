import bankTreasuryUrl from '../assets/images/news_bank_treasury_1797511462942.jpg';
import citySkylineUrl from '../assets/images/news_city_skyline_1797511466424.jpg';
import globalAirportUrl from '../assets/images/news_global_airport_1797511466187.jpg';
import luxuryHotelUrl from '../assets/images/news_luxury_hotel_1797511467789.jpg';
import type { NewspaperArticle, NewspaperBeat } from './newspaperEngine';

export type EditorialImageId =
  | 'city_skyline'
  | 'luxury_hotel'
  | 'bank_treasury'
  | 'global_airport';

export interface EditorialPhotoMeta {
  id: EditorialImageId;
  src: string;
  alt: string;
  caption: string;
  credit: string;
  beatHint: NewspaperBeat;
}

export const EDITORIAL_IMAGES: Record<EditorialImageId, EditorialPhotoMeta> = {
  city_skyline: {
    id: 'city_skyline',
    src: citySkylineUrl,
    alt: 'Metropolitan financial district skyline overlooking the waterfront exchange.',
    caption:
      'Metropolitan exchange district where flagship city title deeds command peak table valuations.',
    credit: 'Mono Chronicle Archive',
    beatHint: 'all',
  },
  luxury_hotel: {
    id: 'luxury_hotel',
    src: luxuryHotelUrl,
    alt: 'Cornerstone luxury grand hotel boulevard façade after full color-group development.',
    caption:
      'Completed luxury corner hotel commanding maximum hospitality tariffs across consolidated blocks.',
    credit: 'Real Estate Desk',
    beatHint: 'real_estate',
  },
  bank_treasury: {
    id: 'bank_treasury',
    src: bankTreasuryUrl,
    alt: 'Central Bank neoclassical trading hall and reserve treasury colonnade.',
    caption:
      'Central Bank clearing hall overseeing reserve liquidity, credit facilities, and treasury settlements.',
    credit: 'Treasury Bureau',
    beatHint: 'transfers_treasury',
  },
  global_airport: {
    id: 'global_airport',
    src: globalAirportUrl,
    alt: 'International transit hub concourse and parked long-haul airliner on the Global Edition circuit.',
    caption:
      'Global transit concourse linking high-traffic airport corridors and intercontinental capital routes.',
    credit: 'Global Transit Desk',
    beatHint: 'real_estate',
  },
};

export function selectEditorialPhotoForArticle(
  article: NewspaperArticle | null | undefined,
  activeBeat: NewspaperBeat
): EditorialPhotoMeta {
  const haystack = article
    ? `${article.kicker} ${article.headline} ${article.deck} ${article.body}`.toLowerCase()
    : '';

  if (
    haystack.includes('airport') ||
    haystack.includes('transit') ||
    haystack.includes('rail') ||
    haystack.includes('airline') ||
    haystack.includes('terminal') ||
    haystack.includes('station')
  ) {
    return EDITORIAL_IMAGES.global_airport;
  }

  if (
    haystack.includes('hotel') ||
    haystack.includes('house') ||
    haystack.includes('residential') ||
    haystack.includes('hospitality') ||
    haystack.includes('monopoly') ||
    haystack.includes('title deed') ||
    haystack.includes('mortgage')
  ) {
    return EDITORIAL_IMAGES.luxury_hotel;
  }

  if (
    haystack.includes('loan') ||
    haystack.includes('treasury') ||
    haystack.includes('central bank') ||
    haystack.includes('treaty') ||
    haystack.includes('accord') ||
    haystack.includes('pact') ||
    haystack.includes('wire') ||
    haystack.includes('dividend') ||
    haystack.includes('tax') ||
    haystack.includes('credit')
  ) {
    return EDITORIAL_IMAGES.bank_treasury;
  }

  if (activeBeat === 'real_estate') {
    return EDITORIAL_IMAGES.luxury_hotel;
  }

  if (activeBeat === 'capital_loans' || activeBeat === 'transfers_treasury') {
    return EDITORIAL_IMAGES.bank_treasury;
  }

  return EDITORIAL_IMAGES.city_skyline;
}

export function getSecondaryEditorialPhoto(
  leadPhotoId: EditorialImageId,
  activeBeat: NewspaperBeat
): EditorialPhotoMeta {
  if (activeBeat === 'real_estate') {
    return leadPhotoId === 'global_airport'
      ? EDITORIAL_IMAGES.luxury_hotel
      : EDITORIAL_IMAGES.global_airport;
  }
  if (activeBeat === 'capital_loans' || activeBeat === 'transfers_treasury') {
    return leadPhotoId === 'city_skyline'
      ? EDITORIAL_IMAGES.bank_treasury
      : EDITORIAL_IMAGES.city_skyline;
  }
  if (leadPhotoId === 'luxury_hotel') {
    return EDITORIAL_IMAGES.bank_treasury;
  }
  if (leadPhotoId === 'bank_treasury') {
    return EDITORIAL_IMAGES.luxury_hotel;
  }
  return EDITORIAL_IMAGES.luxury_hotel;
}

function loadImageAsJpegDataUrl(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      resolve(null);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const targetWidth = img.naturalWidth || 960;
        const targetHeight = img.naturalHeight || 720;
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FBF9F5';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        resolve(dataUrl);
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      resolve(null);
    };

    img.src = src;
  });
}

export async function loadEditorialPhotoDataUrls(): Promise<
  Partial<Record<EditorialImageId, string>>
> {
  const entries = Object.values(EDITORIAL_IMAGES);
  const results = await Promise.allSettled(
    entries.map(async (item) => {
      const dataUrl = await loadImageAsJpegDataUrl(item.src);
      return [item.id, dataUrl] as const;
    })
  );

  const map: Partial<Record<EditorialImageId, string>> = {};
  for (const res of results) {
    if (res.status === 'fulfilled') {
      const [id, dataUrl] = res.value;
      if (dataUrl) {
        map[id] = dataUrl;
      }
    }
  }
  return map;
}
