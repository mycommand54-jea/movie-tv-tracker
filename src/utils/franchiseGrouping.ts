import type {
  MovieCollectionRef,
  SavedFolderItem,
  SortDirection,
  SortField,
} from '../types/movie';

export interface FranchiseGroupCardItem {
  kind: 'series';
  blockId: string;
  name: string;
  posterPath: string | null;
  backdropPath: string | null;
  entries: SavedFolderItem[]; // Chronologically sorted by US release date ascending
  itemKeys: string[];
  pinned: boolean;
  minSortOrder: number;
  yearSpan: string | null;
  averageRating: string | null;
  avgRatingValue: number;
  maxPopularity: number;
  earliestReleaseDate: string;
  latestAddedAt: string;
}

export interface StandaloneMovieCardItem {
  kind: 'movie';
  blockId: string;
  entry: SavedFolderItem;
  itemKeys: [string];
  pinned: boolean;
  minSortOrder: number;
  avgRatingValue: number;
  maxPopularity: number;
  earliestReleaseDate: string;
  latestAddedAt: string;
}

export type FolderGroupedGridItem =
  | FranchiseGroupCardItem
  | StandaloneMovieCardItem;

interface FranchisePrefixRule {
  key: string;
  name: string;
  patterns: RegExp[];
}

/**
 * Fallback franchise title patterns used when TMDB `belongs_to_collection` is absent
 * or still resolving (also merges spin-offs lacking TMDB collection IDs into their
 * matching franchise group).
 */
const FRANCHISE_PREFIX_RULES: FranchisePrefixRule[] = [
  {
    key: 'harry-potter',
    name: 'Harry Potter Collection',
    patterns: [/^harry potter\b/i],
  },
  {
    key: 'star-wars',
    name: 'Star Wars Collection',
    patterns: [
      /^star wars\b/i,
      /^the empire strikes back$/i,
      /^return of the jedi$/i,
      /^rogue one: a star wars story/i,
      /^solo: a star wars story/i,
    ],
  },
  {
    key: 'spider-man',
    name: 'Spider-Man Collection',
    patterns: [
      /^spider-?man\b/i,
      /^the amazing spider-?man\b/i,
    ],
  },
  {
    key: 'fast-and-furious',
    name: 'Fast & Furious Collection',
    patterns: [
      /^(the )?fast (and|&) (the )?furious\b/i,
      /^2 fast 2 furious\b/i,
      /^fast five\b/i,
      /^fast (&|and) furious\b/i,
      /^furious 7\b/i,
      /^the fate of the furious\b/i,
      /^f9\b/i,
      /^fast x\b/i,
    ],
  },
  {
    key: 'pirates-of-the-caribbean',
    name: 'Pirates of the Caribbean Collection',
    patterns: [/^pirates of the caribbean\b/i],
  },
  {
    key: 'transformers',
    name: 'Transformers Collection',
    patterns: [/^transformers\b/i, /^bumblebee$/i],
  },
  {
    key: 'twilight',
    name: 'The Twilight Collection',
    patterns: [/^twilight$/i, /^the twilight saga\b/i],
  },
  {
    key: 'fifty-shades',
    name: 'Fifty Shades Collection',
    patterns: [/^fifty shades\b/i],
  },
  {
    key: 'lord-of-the-rings',
    name: 'The Lord of the Rings Collection',
    patterns: [/^the lord of the rings\b/i],
  },
  {
    key: 'the-hobbit',
    name: 'The Hobbit Collection',
    patterns: [/^the hobbit\b/i],
  },
  {
    key: 'jurassic-park',
    name: 'Jurassic Park Collection',
    patterns: [/^jurassic (park|world)\b/i],
  },
  {
    key: 'mission-impossible',
    name: 'Mission: Impossible Collection',
    patterns: [/^mission:?\s*impossible\b/i],
  },
  {
    key: 'john-wick',
    name: 'John Wick Collection',
    patterns: [/^john wick\b/i],
  },
  {
    key: 'toy-story',
    name: 'Toy Story Collection',
    patterns: [/^toy story\b/i],
  },
  {
    key: 'hunger-games',
    name: 'The Hunger Games Collection',
    patterns: [/^the hunger games\b/i],
  },
  {
    key: 'divergent',
    name: 'The Divergent Collection',
    patterns: [
      /^divergent$/i,
      /^insurgent$/i,
      /^allegiant$/i,
      /^the divergent series\b/i,
    ],
  },
  {
    key: 'maze-runner',
    name: 'The Maze Runner Collection',
    patterns: [/^(the )?maze runner\b/i],
  },
  {
    key: 'after',
    name: 'After Collection',
    patterns: [
      /^after$/i,
      /^after we (collided|fell)\b/i,
      /^after ever (happy|everything)\b/i,
      /^after everything$/i,
    ],
  },
  {
    key: 'bridget-jones',
    name: 'Bridget Jones Collection',
    patterns: [/^bridget jones/i],
  },
  {
    key: 'pitch-perfect',
    name: 'Pitch Perfect Collection',
    patterns: [/^pitch perfect\b/i],
  },
  {
    key: 'the-hangover',
    name: 'The Hangover Collection',
    patterns: [/^the hangover\b/i],
  },
  {
    key: 'bad-boys',
    name: 'Bad Boys Collection',
    patterns: [/^bad boys\b/i],
  },
  {
    key: 'bourne',
    name: 'The Bourne Collection',
    patterns: [/^the bourne\b/i, /^jason bourne$/i],
  },
  {
    key: 'taken',
    name: 'Taken Collection',
    patterns: [/^taken(\s+[23])?$/i],
  },
  {
    key: 'men-in-black',
    name: 'Men in Black Collection',
    patterns: [/^men in black\b/i],
  },
  {
    key: 'ice-age',
    name: 'Ice Age Collection',
    patterns: [/^ice age\b/i],
  },
  {
    key: 'cars',
    name: 'Cars Collection',
    patterns: [/^cars(\s+[23])?$/i],
  },
  {
    key: 'hotel-transylvania',
    name: 'Hotel Transylvania Collection',
    patterns: [/^hotel transylvania\b/i],
  },
  {
    key: 'alvin-chipmunks',
    name: 'Alvin and the Chipmunks Collection',
    patterns: [/^alvin and the chipmunks\b/i],
  },
  {
    key: 'night-at-the-museum',
    name: 'Night at the Museum Collection',
    patterns: [/^night at the museum\b/i],
  },
  {
    key: 'narnia',
    name: 'The Chronicles of Narnia Collection',
    patterns: [/^the chronicles of narnia\b/i],
  },
  {
    key: 'insidious',
    name: 'Insidious Collection',
    patterns: [/^insidious\b/i],
  },
  {
    key: 'final-destination',
    name: 'Final Destination Collection',
    patterns: [/^(the )?final destination\b/i],
  },
  {
    key: 'a-quiet-place',
    name: 'A Quiet Place Collection',
    patterns: [/^a quiet place\b/i],
  },
  {
    key: 'conjuring',
    name: 'The Conjuring Collection',
    patterns: [/^the conjuring\b/i],
  },
  {
    key: 'scream',
    name: 'Scream Collection',
    patterns: [/^scream(\s+[23456]|(\s+(iv|v|vi)))?$/i],
  },
  {
    key: 'saw',
    name: 'Saw Collection',
    patterns: [/^saw(\s+([234567]|ii|iii|iv|v|vi|3d|x))?$/i, /^jigsaw$/i],
  },
  {
    key: 'the-matrix',
    name: 'The Matrix Collection',
    patterns: [/^the matrix\b/i],
  },
  {
    key: 'indiana-jones',
    name: 'Indiana Jones Collection',
    patterns: [/^indiana jones\b/i, /^raiders of the lost ark$/i],
  },
  {
    key: 'back-to-the-future',
    name: 'Back to the Future Collection',
    patterns: [/^back to the future\b/i],
  },
  {
    key: 'rocky',
    name: 'Rocky Collection',
    patterns: [/^rocky(\s+([2345]|ii|iii|iv|v|balboa))?$/i],
  },
  {
    key: 'x-men',
    name: 'X-Men Collection',
    patterns: [/^x-?men\b/i, /^x2\b/i],
  },
  {
    key: 'shrek',
    name: 'Shrek Collection',
    patterns: [/^shrek\b/i],
  },
  {
    key: 'despicable-me',
    name: 'Despicable Me Collection',
    patterns: [/^despicable me\b/i],
  },
  {
    key: 'kung-fu-panda',
    name: 'Kung Fu Panda Collection',
    patterns: [/^kung fu panda\b/i],
  },
  {
    key: 'how-to-train-your-dragon',
    name: 'How to Train Your Dragon Collection',
    patterns: [/^how to train your dragon\b/i],
  },
  {
    key: 'alien',
    name: 'Alien Collection',
    patterns: [/^alien(s|\s*3|:\s*resurrection|:\s*covenant|:\s*romulus)?$/i],
  },
  {
    key: 'terminator',
    name: 'The Terminator Collection',
    patterns: [/^(the )?terminator\b/i],
  },
  {
    key: 'mad-max',
    name: 'Mad Max Collection',
    patterns: [/^mad max\b/i, /^furiosa: a mad max saga/i],
  },
  {
    key: 'planet-of-the-apes',
    name: 'Planet of the Apes Collection',
    patterns: [/\bplanet of the apes\b/i],
  },
  {
    key: 'the-godfather',
    name: 'The Godfather Collection',
    patterns: [/^the godfather\b/i],
  },
  {
    key: 'the-dark-knight',
    name: 'The Dark Knight Collection',
    patterns: [/^batman begins$/i, /^the dark knight(\s+rises)?$/i],
  },
  {
    key: 'avengers',
    name: 'The Avengers Collection',
    patterns: [/^(the )?avengers\b/i],
  },
  {
    key: 'iron-man',
    name: 'Iron Man Collection',
    patterns: [/^iron man\b/i],
  },
  {
    key: 'captain-america',
    name: 'Captain America Collection',
    patterns: [/^captain america\b/i],
  },
  {
    key: 'thor',
    name: 'Thor Collection',
    patterns: [/^thor\b/i],
  },
  {
    key: 'guardians-of-the-galaxy',
    name: 'Guardians of the Galaxy Collection',
    patterns: [/^guardians of the galaxy\b/i],
  },
  {
    key: 'deadpool',
    name: 'Deadpool Collection',
    patterns: [/^deadpool\b/i],
  },
  {
    key: 'die-hard',
    name: 'Die Hard Collection',
    patterns: [/^die hard\b/i, /^live free or die hard$/i, /^a good day to die hard$/i],
  },
  {
    key: 'oceans',
    name: "Ocean's Collection",
    patterns: [/^ocean'?s\s+(eleven|twelve|thirteen|8|eight)\b/i],
  },
  {
    key: 'madagascar',
    name: 'Madagascar Collection',
    patterns: [/^madagascar\b/i],
  },
  {
    key: 'rush-hour',
    name: 'Rush Hour Collection',
    patterns: [/^rush hour\b/i],
  },
  {
    key: 'ghostbusters',
    name: 'Ghostbusters Collection',
    patterns: [/^ghostbusters\b/i],
  },
  {
    key: 'the-mummy',
    name: 'The Mummy Collection',
    patterns: [/^the mummy(\s+(returns|:\s*tomb))?/i],
  },
  {
    key: 'the-purge',
    name: 'The Purge Collection',
    patterns: [/^(the )?(first |forever )?purge\b/i],
  },
  {
    key: 'paranormal-activity',
    name: 'Paranormal Activity Collection',
    patterns: [/^paranormal activity\b/i],
  },
  {
    key: 'halloween',
    name: 'Halloween Collection',
    patterns: [/^halloween\b/i],
  },
  {
    key: 'to-all-the-boys',
    name: 'To All the Boys Collection',
    patterns: [/^to all the boys\b/i],
  },
];

export function matchFallbackFranchisePrefix(
  title: string
): { key: string; name: string } | null {
  const cleaned = title.trim();
  if (!cleaned) return null;

  for (const rule of FRANCHISE_PREFIX_RULES) {
    if (rule.patterns.some((rx) => rx.test(cleaned))) {
      return { key: rule.key, name: rule.name };
    }
  }
  return null;
}

function sortEntriesChronologically(
  entries: SavedFolderItem[]
): SavedFolderItem[] {
  return [...entries].sort((a, b) => {
    const ad = a.item.usReleaseDate || '';
    const bd = b.item.usReleaseDate || '';
    if (!ad && !bd) return a.sortOrder - b.sortOrder;
    if (!ad) return 1;
    if (!bd) return -1;
    const cmp = ad.localeCompare(bd);
    return cmp !== 0 ? cmp : a.sortOrder - b.sortOrder;
  });
}

function computeYearSpan(entries: SavedFolderItem[]): string | null {
  const years = entries
    .map((e) => Number(e.item.usReleaseYear))
    .filter((y) => Number.isFinite(y) && y > 1800);
  if (years.length === 0) return null;
  const min = Math.min(...years);
  const max = Math.max(...years);
  return min === max ? String(min) : `${min}–${max}`;
}

function computeAverageRating(entries: SavedFolderItem[]): {
  label: string | null;
  value: number;
} {
  const rated = entries.filter((e) => e.item.voteAverage > 0);
  if (rated.length === 0) return { label: null, value: 0 };
  const avg =
    rated.reduce((sum, e) => sum + e.item.voteAverage, 0) / rated.length;
  return { label: avg.toFixed(1), value: avg };
}

interface RawBucket {
  blockId: string;
  name: string;
  posterPath: string | null;
  backdropPath: string | null;
  entries: SavedFolderItem[];
  prefixKey: string | null;
}

/**
 * Groups saved movies inside the "15th" folder by TMDB `belongs_to_collection`
 * (with fallback franchise prefix matching):
 * - Any series with 2+ saved movies becomes one clickable `FranchiseGroupCardItem`
 * - Standalone movies (not part of a multi-movie series in "15th") remain normal
 *   `StandaloneMovieCardItem` cards right alongside them.
 */
export function buildFolderGroupedGridItems(
  entries: SavedFolderItem[],
  resolvedCollectionRefs: Map<number, MovieCollectionRef | null>,
  sortField: SortField,
  sortDirection: SortDirection
): FolderGroupedGridItem[] {
  const buckets = new Map<string, RawBucket>();
  const prefixKeyToBucketId = new Map<string, string>();
  const ungrouped: SavedFolderItem[] = [];

  // Pass 1: Group entries that have TMDB belongs_to_collection metadata
  for (const entry of entries) {
    const ref =
      entry.item.belongsToCollection ??
      resolvedCollectionRefs.get(entry.item.id) ??
      null;

    if (ref && ref.id && ref.name) {
      const bucketId = `col:${ref.id}`;
      const existing = buckets.get(bucketId);
      const prefix = matchFallbackFranchisePrefix(entry.item.title);
      if (existing) {
        existing.entries.push(entry);
        if (!existing.posterPath && ref.posterPath) {
          existing.posterPath = ref.posterPath;
        }
        if (!existing.backdropPath && ref.backdropPath) {
          existing.backdropPath = ref.backdropPath;
        }
      } else {
        buckets.set(bucketId, {
          blockId: bucketId,
          name: ref.name,
          posterPath: ref.posterPath ?? null,
          backdropPath: ref.backdropPath ?? null,
          entries: [entry],
          prefixKey: prefix?.key ?? null,
        });
      }
      if (prefix && !prefixKeyToBucketId.has(prefix.key)) {
        prefixKeyToBucketId.set(prefix.key, bucketId);
      }
    } else {
      ungrouped.push(entry);
    }
  }

  // Pass 2: For entries lacking TMDB belongs_to_collection, merge into matching TMDB bucket
  // or group by fallback franchise prefix
  const remainingStandalone: SavedFolderItem[] = [];
  for (const entry of ungrouped) {
    const prefix = matchFallbackFranchisePrefix(entry.item.title);
    if (prefix) {
      const existingBucketId =
        prefixKeyToBucketId.get(prefix.key) ?? `prefix:${prefix.key}`;
      const existing = buckets.get(existingBucketId);
      if (existing) {
        existing.entries.push(entry);
      } else {
        buckets.set(existingBucketId, {
          blockId: existingBucketId,
          name: prefix.name,
          posterPath: null,
          backdropPath: null,
          entries: [entry],
          prefixKey: prefix.key,
        });
        prefixKeyToBucketId.set(prefix.key, existingBucketId);
      }
    } else {
      remainingStandalone.push(entry);
    }
  }

  const gridItems: FolderGroupedGridItem[] = [];

  for (const bucket of buckets.values()) {
    if (bucket.entries.length >= 2) {
      const chronological = sortEntriesChronologically(bucket.entries);
      const { label: averageRating, value: avgRatingValue } =
        computeAverageRating(chronological);
      const pinned = chronological.some((e) => e.pinned);
      const minSortOrder = Math.min(...chronological.map((e) => e.sortOrder));
      const maxPopularity = Math.max(
        ...chronological.map((e) => e.item.popularity ?? e.item.voteCount ?? 0)
      );
      const earliestReleaseDate =
        chronological.find((e) => e.item.usReleaseDate)?.item.usReleaseDate ??
        '0000-00-00';
      const latestAddedAt = chronological
        .map((e) => e.addedAt)
        .sort()
        .at(-1) ?? '';

      gridItems.push({
        kind: 'series',
        blockId: bucket.blockId,
        name: bucket.name,
        posterPath:
          bucket.posterPath ||
          chronological.find((e) => e.item.posterPath)?.item.posterPath ||
          null,
        backdropPath:
          bucket.backdropPath ||
          chronological.find((e) => e.item.backdropPath)?.item.backdropPath ||
          null,
        entries: chronological,
        itemKeys: chronological.map((e) => e.itemKey),
        pinned,
        minSortOrder,
        yearSpan: computeYearSpan(chronological),
        averageRating,
        avgRatingValue,
        maxPopularity,
        earliestReleaseDate,
        latestAddedAt,
      });
    } else if (bucket.entries.length === 1) {
      remainingStandalone.push(bucket.entries[0]);
    }
  }

  for (const entry of remainingStandalone) {
    gridItems.push({
      kind: 'movie',
      blockId: `movie:${entry.itemKey}`,
      entry,
      itemKeys: [entry.itemKey],
      pinned: entry.pinned,
      minSortOrder: entry.sortOrder,
      avgRatingValue: entry.item.voteAverage,
      maxPopularity: entry.item.popularity ?? entry.item.voteCount ?? 0,
      earliestReleaseDate: entry.item.usReleaseDate || '0000-00-00',
      latestAddedAt: entry.addedAt,
    });
  }

  if (sortField === 'custom') {
    return gridItems.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return a.minSortOrder - b.minSortOrder;
    });
  }

  const dir = sortDirection === 'asc' ? 1 : -1;
  return gridItems.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (sortField === 'rating') {
      return (a.avgRatingValue - b.avgRatingValue) * dir;
    }
    if (sortField === 'release_date') {
      return a.earliestReleaseDate.localeCompare(b.earliestReleaseDate) * dir;
    }
    if (sortField === 'popularity') {
      return (a.maxPopularity - b.maxPopularity) * dir;
    }
    return a.latestAddedAt.localeCompare(b.latestAddedAt) * dir;
  });
}
