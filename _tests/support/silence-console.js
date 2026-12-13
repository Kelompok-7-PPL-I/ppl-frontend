// Membungkam console.log/error/warn dari kode aplikasi selama tes berjalan.
// Tes error-path (mis. "DB down") sengaja memicu console.error di route; itu bukan kegagalan tes.
// Jalankan dengan SHOW_LOGS=1 npm test jika ingin melihat lognya.
if (!process.env.SHOW_LOGS) {
  beforeAll(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(console, "log").mockImplementation(() => {});
  });
}
