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
  ratingTrend: RatingTrend;
  sessionSummary: SessionSummary;
  timeOfDay: ResultBreakdown[];
  weekdays: ResultBreakdown[];
  sessionPositions: ResultBreakdown[];
  sessionLengths: ResultBreakdown[];
  afterResults: ResultBreakdown[];
  opponentRatingBands: ResultBreakdown[];
  endings: ResultBreakdown[];
  clock: ClockInsights;
  accuracy: AccuracyInsights;
  openings: OpeningGameInsights[];
  whiteOpenings: OpeningGameInsights[];
  blackOpenings: OpeningGameInsights[];
  monthlyResults: MonthlyGameInsights[];
};

export type ColorGameInsights = {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  ratingAtEnd: number | null;
};

export type RatingTrend = {
  first: number | null;
  last: number | null;
  peak: number | null;
  low: number | null;
};

export type SessionSummary = {
  count: number;
  averageGames: number | null;
  medianGames: number | null;
  longestGames: number;
};

export type ResultBreakdown = {
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
};

export type ClockInsights = {
  games: number;
  move10MedianSeconds: number | null;
  move20MedianSeconds: number | null;
  move30MedianSeconds: number | null;
  under10Seconds: ResultBreakdown;
  neverUnder10Seconds: ResultBreakdown;
  timeoutGames: number;
  timeoutMedianMoves: number | null;
  slowerOpening: ResultBreakdown;
  fasterOpening: ResultBreakdown;
};

export type AccuracyInsights = {
  games: number;
  average: number | null;
  winsAverage: number | null;
  lossesAverage: number | null;
  bySessionPosition: Array<{
    label: string;
    average: number;
    games: number;
  }>;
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
  ratingAtEnd: number | null;
};
