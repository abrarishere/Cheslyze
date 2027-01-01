use tauri::Manager;

mod app_updates;
mod database;
mod downloads;
mod engine;
mod game_review;
mod pgn_import;
mod position_index;
mod user_media;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(engine::EngineManager::default())
        .manage(game_review::GameReviewManager::default())
        .manage(pgn_import::ImportManager::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let database = database::DatabaseManager::open(&app_data_dir).map_err(|error| {
                eprintln!("Could not initialize the application database: {error}");
                std::io::Error::other(error)
            })?;
            if !app.manage(database) {
                return Err(std::io::Error::other(
                    "The application database state was already registered.",
                )
                .into());
            }
            position_index::start_background_indexing(app.handle().clone()).map_err(|error| {
                eprintln!("Could not start position index worker: {error}");
                std::io::Error::other(error)
            })?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_updates::check_for_updates,
            user_media::save_user_media,
            user_media::get_user_media,
            user_media::delete_user_media,
            downloads::download_pgn_file,
            downloads::download_player_games,
            downloads::online_stats::get_online_player_stats,
            database::list_collections,
            database::get_account_game_insights,
            database::rename_collection,
            database::delete_collection,
            database::list_collection_games,
            database::search_collection_games,
            database::get_position_explorer,
            database::get_position_index_status,
            database::load_collection_game,
            database::delete_collection_game,
            database::move_collection_game,
            database::update_collection_game,
            database::save_pgn_game,
            database::export_collection_game_pgn,
            database::export_collection_pgn,
            pgn_import::start_pgn_import,
            pgn_import::cancel_pgn_import,
            engine::engine_start,
            engine::engine_shutdown,
            engine::engine_analyze,
            engine::engine_probe_config,
            game_review::start_game_review,
            game_review::cancel_game_review,
            game_review::classify_live_moves
        ])
        .run(tauri::generate_context!())
        .expect("error while running Cheslyze");
}
