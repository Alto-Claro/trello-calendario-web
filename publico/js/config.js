/* Configuración de la versión PÚBLICA (Power-Up del directorio de Trello).
 *
 * ./deploy.sh publico copia este archivo como js/config.js en la carpeta /publico/ de la web.
 * No pongas aquí nada de la agencia: ni el script de Drive, ni el ID de cliente de Google.
 * Cada tablero configura su propio servidor de archivos en los ajustes del Power-Up (BOARD_STORAGE).
 */
window.CAL_CONFIG = {
  APP_KEY: '9bda955fba87cd61cc1a49aed138b514', // API key del Power-Up público «Calendario Libre» (ID 6b211c36a952369728ce2bb3)
  APP_NAME: 'Calendario Libre',
  APP_AUTHOR: 'Alto y Claro',
  PUBLIC: true,            // versión pública: textos y enlaces de ayuda para cualquier usuario
  DOWNLOAD_URL: '',
  TRELLO_MAX_MB: 10,
  GOOGLE_CLIENT_ID: '',
  DRIVE_UPLOAD_URL: '',
  // Cada tablero puede indicar en sus ajustes la URL de su propio script de Google (apps-script/Codigo.gs),
  // y los archivos grandes se guardan en el Drive de quien lo publicó. Solo se aceptan URLs de script.google.com.
  BOARD_STORAGE: true,
  DRIVE_PARENT_ID: '',
  DRIVE_SHARE: 'anyone'
};
