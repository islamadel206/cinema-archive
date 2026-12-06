export type RecommendationCategory = 'game-night';

export interface CuratedRecommendation {
  uid: string;
  category: RecommendationCategory;
  priority: number;
}

// Interim validated subset; the recommendation import replaces this with all 120 records.
export const curatedRecommendations: CuratedRecommendation[] = [
  {
    "uid": "ca-netflix-movie-2019-murder-mystery",
    "category": "game-night",
    "priority": 5
  },
  {
    "uid": "ca-archive-movie-2019-knives-out",
    "category": "game-night",
    "priority": 6
  },
  {
    "uid": "ca-archive-movie-2019-ready-or-not",
    "category": "game-night",
    "priority": 8
  },
  {
    "uid": "ca-archive-movie-2016-the-nice-guys",
    "category": "game-night",
    "priority": 16
  },
  {
    "uid": "ca-archive-movie-2018-a-simple-favor",
    "category": "game-night",
    "priority": 18
  },
  {
    "uid": "ca-archive-movie-2022-glass-onion-a-knives-out-mystery",
    "category": "game-night",
    "priority": 23
  },
  {
    "uid": "ca-archive-movie-2014-22-jump-street",
    "category": "game-night",
    "priority": 31
  },
  {
    "uid": "ca-archive-movie-2018-tag",
    "category": "game-night",
    "priority": 38
  },
  {
    "uid": "ca-archive-movie-2016-central-intelligence",
    "category": "game-night",
    "priority": 72
  },
  {
    "uid": "ca-archive-movie-2017-the-hitman-s-bodyguard",
    "category": "game-night",
    "priority": 73
  },
  {
    "uid": "ca-archive-movie-2015-the-man-from-u-n-c-l-e",
    "category": "game-night",
    "priority": 74
  },
  {
    "uid": "ca-archive-movie-2019-the-gentlemen",
    "category": "game-night",
    "priority": 75
  },
  {
    "uid": "ca-archive-movie-2018-ocean-s-eight",
    "category": "game-night",
    "priority": 82
  },
  {
    "uid": "ca-archive-movie-2013-now-you-see-me",
    "category": "game-night",
    "priority": 83
  },
  {
    "uid": "ca-archive-movie-2016-war-dogs",
    "category": "game-night",
    "priority": 107
  },
  {
    "uid": "ca-archive-movie-2013-american-hustle",
    "category": "game-night",
    "priority": 108
  },
  {
    "uid": "ca-archive-movie-2021-red-notice",
    "category": "game-night",
    "priority": 113
  },
  {
    "uid": "ca-archive-movie-2022-the-menu",
    "category": "game-night",
    "priority": 117
  },
  {
    "uid": "ca-archive-movie-2020-palm-springs",
    "category": "game-night",
    "priority": 118
  },
  {
    "uid": "ca-popularity-movie-2014-wild-tales-community",
    "category": "game-night",
    "priority": 119
  },
  {
    "uid": "ca-popularity-movie-2000-nine-queens-community",
    "category": "game-night",
    "priority": 120
  }
];
