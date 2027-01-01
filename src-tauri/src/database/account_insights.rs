use super::DatabaseManager;

#[path = "account_insights/aggregation.rs"]
mod aggregation;
#[path = "account_insights/classification.rs"]
mod classification;
#[path = "account_insights/pgn_stats.rs"]
mod pgn_stats;
#[path = "account_insights/query.rs"]
mod query;
#[path = "account_insights/types.rs"]
mod types;

pub use query::get_account_game_insights;
pub use types::AccountGameInsights;
