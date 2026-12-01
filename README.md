# Kanvas Besar

Aplikasi lokal untuk menyiapkan clipart Etsy dari gambar PNG dan JPG. Semua gambar diproses di perangkat dengan Chrome atau Chromium modern. Aplikasi dapat dipakai offline tanpa instalasi paket.

## Buka aplikasi

Ekstrak ZIP sebelum membuka aplikasi.

- Windows — klik dua kali `Run-Chrome.bat`.
- macOS — buka `Run-Chrome.command` dari Finder.
- Linux — jalankan `./Run-Chrome.command` dari folder aplikasi.
- Di semua sistem, Anda juga bisa membuka `index.html` langsung di Chrome.

## Proses satu atau beberapa produk

1. Beri nama sesi produk dan pilih atau seret file ke kotak sesi tersebut. Maksimal 10 sesi dapat dibuka sekaligus.
2. Pilih ukuran sisi terpanjang dari 2.000 sampai 6.000 piksel. Rasio aspek dipertahankan. Gambar yang lebih besar dari target akan diperkecil.
3. Pilih level Cepat, Seimbang, atau Detail. Coba Seimbang + Clipart untuk gambar dengan tepi jelas, Foto untuk gradasi lembut, atau Pixel art untuk piksel yang tetap tegas. Model memakai resampling lokal. Pilihan 300 DPI menulis metadata cetak pada PNG atau JPG.
4. Pilih kompresi. Pada PNG, Sedang dan Ekstrem mengurangi variasi warna sambil mempertahankan alpha. Ekstrem dapat membuat gradasi lebih terlihat bertingkat. JPG memakai kualitas enkode yang lebih rendah untuk kompresi lebih agresif dan mengisi area transparan dengan putih.
5. Klik **Proses sesi** atau **Proses semua**. Gambar diproses satu per satu di worker. Pengaturan diambil saat setiap gambar mulai. Untuk memperbarui hasil lama, ubah pengaturan lalu klik **Proses ulang** pada gambar.
6. Unduh satuan, ZIP per sesi, atau ZIP semua hasil yang sudah tersedia. ZIP semua menyimpan tiap sesi di folder tersendiri. Saat memakai penomoran, urutan dimulai dari 1 di setiap sesi dan tetap mengikuti urutan penambahan file.

Antrean dan hasil tersimpan selama tab terbuka. Unduh hasil sebelum menutup atau memuat ulang tab. ZIP klasik punya batas 4 GB. Gunakan ZIP per sesi atau unduhan satuan jika hasil gabungan terlalu besar.
