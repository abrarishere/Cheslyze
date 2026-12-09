export type Provider = "chesscom" | "lichess";

export type OnlineAccount = {
  id: string;
  provider: Provider;
  username: string;
  lastSyncedAt?: number;
};

export type OnlineTimeControlStats = {
  timeControl: string;
  totalGames: number | null;
  wins: number | null;
  draws: number | null;
  losses: number | null;
  currentRating: number | null;
  peakRating: number | null;
  ratingProgress: number | null;
  currentRatingUpdatedAt: number | null;
  peakRatingAchievedAt: number | null;
};

export type PlayerStats = {
  provider: Provider;
  username: string;
  totalGames: number;
  wins: number;
  draws: number;
  losses: number;
  rapidRating: number | null;
  blitzRating: number | null;
  bulletRating: number | null;
  puzzleRating: number | null;
  ratedGames: number | null;
  accountCreatedAt: number | null;
  lastOnlineAt: number | null;
  totalPlayTimeSeconds: number | null;
  timeControls: OnlineTimeControlStats[];
};

export type AccountGameInsights = {
  totalGames: number;
  gamesWithRatings: number;
  timeControls: TimeControlGameInsights[];
};

export type TimeControlGameInsights = {
  timeControl: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  gamesWithRatings: number;
  white: ColorGameInsights;
  black: ColorGameInsights;
  higherRatedGames: number;
  winsAgainstHigherRated: number;
  averagePlayerRating: number | null;
  averageOpponentRating: number | null;
  averagePlies: number | null;
  bestWinStreak: number;
  bestLossStreak: number;
  currentWinStreak: number;
  currentLossStreak: number;
  longestUnbeatenStreak: number;
  firstGameDate: string | null;
  lastGameDate: string | null;
  openings: OpeningGameInsights[];
  monthlyResults: MonthlyGameInsights[];
};

export type ColorGameInsights = {
  games: number;
  wins: number;
  draws: number;
  losses: number;
};

export type OpeningGameInsights = {
  name: string;
  eco: string | null;
  samplePgn: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
};

export type MonthlyGameInsights = {
  month: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
};
