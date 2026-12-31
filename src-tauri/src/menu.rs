//! Native menu bar. Custom items are sent to the interface as `menu` events.

use tauri::menu::{Menu, MenuBuilder, MenuItem, SubmenuBuilder};
use tauri::{AppHandle, Runtime};

const NAME: &str = "Nexus vlv";

pub fn build<R: Runtime>(app: &AppHandle<R>, spanish: bool) -> tauri::Result<Menu<R>> {
    let t = |en: &str, es: &str| if spanish { es.to_string() } else { en.to_string() };
    let item = |id: &str, text: String, key: Option<&str>| MenuItem::with_id(app, id, text, true, key);

    let main = SubmenuBuilder::new(app, NAME)
        .item(&item("about", t("About Nexus vlv", "Acerca de Nexus vlv"), None)?)
        .item(&item("check-update", t("Check for updates", "Buscar actualizaciones"), None)?)
        .separator()
        .item(&item("settings", t("Settings", "Configuración"), Some("Cmd+,"))?)
        .separator()
        .hide_with_text(t("Hide Nexus vlv", "Ocultar Nexus vlv"))
        .hide_others_with_text(t("Hide others", "Ocultar otros"))
        .show_all_with_text(t("Show all", "Mostrar todo"))
        .separator()
        // Not the predefined item: running terminals must be confirmed first.
        .item(&item("quit", t("Quit Nexus vlv", "Salir de Nexus vlv"), Some("Cmd+Q"))?)
        .build()?;
    let file = SubmenuBuilder::new(app, t("File", "Archivo"))
        .item(&item("add-project", t("Add project", "Agregar proyecto"), Some("Cmd+O"))?)
        .separator()
        .item(&item("quick-open", t("Go to file…", "Ir a archivo…"), Some("Cmd+P"))?)
        .item(&item("show-files", t("Files", "Archivos"), Some("Cmd+Shift+E"))?)
        .separator()
        .item(&item("new-tab", t("New tab", "Nueva pestaña"), Some("Cmd+T"))?)
        .item(&item("close-tab", t("Close tab", "Cerrar pestaña"), Some("Cmd+W"))?)
        .build()?;
    let edit = SubmenuBuilder::new(app, t("Edit", "Edición"))
        .undo_with_text(t("Undo", "Deshacer"))
        .redo_with_text(t("Redo", "Rehacer"))
        .separator()
        .cut_with_text(t("Cut", "Cortar"))
        .copy_with_text(t("Copy", "Copiar"))
        .paste_with_text(t("Paste", "Pegar"))
        .select_all_with_text(t("Select all", "Seleccionar todo"))
        .build()?;
    let view = SubmenuBuilder::new(app, t("View", "Ver"))
        .item(&item("refresh", t("Refresh", "Actualizar"), Some("Cmd+R"))?)
        .item(&item("sidebar", t("Show or hide sidebar", "Mostrar u ocultar barra lateral"), Some("Cmd+B"))?)
        .item(&item("terminal", t("Terminal", "Terminal"), Some("Cmd+J"))?)
        .item(&item("repo-terminal", t("Repository terminal", "Terminal del repositorio"), Some("Ctrl+Cmd+J"))?)
        .item(&item("next-tab", t("Next tab", "Pestaña siguiente"), Some("Cmd+Shift+]"))?)
        .item(&item("previous-tab", t("Previous tab", "Pestaña anterior"), Some("Cmd+Shift+["))?)
        .separator()
        .fullscreen_with_text(t("Enter full screen", "Pantalla completa"))
        .build()?;
    let window = SubmenuBuilder::new(app, t("Window", "Ventana"))
        .minimize_with_text(t("Minimize", "Minimizar"))
        .maximize_with_text("Zoom")
        .build()?;
    MenuBuilder::new(app).items(&[&main, &file, &edit, &view, &window]).build()
}

#[tauri::command]
pub fn set_menu_language(app: AppHandle, spanish: bool) -> crate::error::Result<()> {
    build(&app, spanish)
        .and_then(|menu| app.set_menu(menu))
        .map(drop)
        .map_err(|e| crate::error::AppError::new("io", e.to_string()))
}
