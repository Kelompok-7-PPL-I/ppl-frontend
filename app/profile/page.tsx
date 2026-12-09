"use client";

import { createClient } from '@/utils/supabase/client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { MapPin, Pencil, Home, Plus } from 'lucide-react';
import { useToast } from "@/app/context/ToastContext";

export default function ProfilePage() {
    const supabase = createClient();
    const queryClient = useQueryClient();
    const [profile, setProfile] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [showSuccess, setShowSuccess] = useState(false);
    const [showDeleteSuccess, setShowDeleteSuccess] = useState(false);
    const [stats, setStats] = useState({ orders: 0, reviews: 0 });
    const { toast } = useToast();

    // State untuk fetch data wilayah
    const [provinces, setProvinces] = useState<any[]>([]);
    const [regencies, setRegencies] = useState<any[]>([]);
    const [districts, setDistricts] = useState<any[]>([]);
    const [villages, setVillages] = useState<any[]>([]);

    // State loading untuk dropdown
    const [dropdownLoading, setDropdownLoading] = useState({
        prov: false, kab: false, kec: false, kel: false
    });

    // State untuk fitur edit
    const [modalType, setModalType] = useState<'kontak' | 'alamat_list' | 'alamat_form' | null>(null);    
    const [addresses, setAddresses] = useState<any[]>([]); // Simpan semua alamat
    const [selectedAddress, setSelectedAddress] = useState<any>(null); // Untuk Edit alamat spesifik
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [showWarning, setShowWarning] = useState<{ type: 'hapus' | 'close', active: boolean }>({ 
        type: 'close', 
        active: false 
    });

    // Form Data Kontak
    const [formData, setFormData] = useState({
        nama: '',
        nomor_telp: '',
        alamat: ''
    });

    const handleOpenEditKontak = () => {
        setFormData({
            nama: profile?.nama || '',
            nomor_telp: profile?.nomor_telp || '',
            alamat: profile?.alamat || ''
        });
        setModalType('kontak');
    };

    // Form Data Alamat
    const [addressFormData, setAddressFormData] = useState({
        label_alamat: '',
        nama_penerima: '',
        nomor_telepon: '',
        alamat_lengkap: '',
        provinsi: '',
        kecamatan: '',
        kelurahan: '',
        kota_kabupaten: '',
        kode_pos: '',
        is_utama: false
    });

    useEffect(() => {
        const fetchProfile = async () => {
            const session = await getSession();
            const email = session?.user?.email;
            
            if (email) {
                const { data, error } = await supabase
                    .from('pengguna')
                    .select('*')
                    .eq('email', email)
                    .single();
                
                if (!error) {
                    setProfile(data);
                }
            }
            setLoading(false);
        };

        fetchProfile();
    }, [supabase]);

    useEffect(() => {
        const fetchAllData = async () => {
            setLoading(true);
            try {
                const session = await getSession();
                const email = session?.user?.email;
                
                if (email) {
                    // Ambil Data Profil dari tabel pengguna
                    const { data: userData, error: userError } = await supabase
                        .from('pengguna')
                        .select('*')
                        .eq('email', email)
                        .single();
                    
                    if (userData) {
                        setProfile(userData);
                        
                        // Ambil Daftar Alamat
                        const { data: addrData } = await supabase
                            .from('alamat_pengguna')
                            .select('*')
                            .eq('id_user', userData.id)
                            .order('is_utama', { ascending: false });

                        if (addrData) setAddresses(addrData);

                        // Ambil Stats (Orders & Reviews)
                        const { count: orderCount } = await supabase
                            .from('pesanan')
                            .select('*', { count: 'exact', head: true })
                            .eq('id_user', userData.id);

                        const { count: reviewCount } = await supabase
                            .from('ulasan')
                            .select('*', { count: 'exact', head: true })
                            .eq('id_user', userData.id);

                        setStats({ 
                            orders: orderCount || 0, 
                            reviews: reviewCount || 0 
                        });
                    }
                }
            } catch (err) {
                console.error("Fetch Error:", err);
            } finally {
                setLoading(false);
            }
        };

        fetchAllData();
    }, [supabase]);

    useEffect(() => {
        if (selectedAddress && modalType === 'alamat_form') {
            setAddressFormData({
                label_alamat: selectedAddress.label_alamat || '',
                nama_penerima: selectedAddress.nama_penerima || '',
                nomor_telepon: selectedAddress.nomor_telepon || '',
                alamat_lengkap: selectedAddress.alamat_lengkap || '',
                provinsi: selectedAddress.provinsi || '',
                kecamatan: selectedAddress.kecamatan || '',
                kelurahan: selectedAddress.kelurahan || '',
                kota_kabupaten: selectedAddress.kota_kabupaten || '',
                kode_pos: selectedAddress.kode_pos || '',
                is_utama: selectedAddress.is_utama || false
            });
        } else if (modalType === 'alamat_form') {
            // Reset form jika klik Tambah Baru
            setAddressFormData({
                label_alamat: '', nama_penerima: '', nomor_telepon: '',
                alamat_lengkap: '', provinsi: '', kecamatan: '', kelurahan: '', kota_kabupaten: '', kode_pos: '', is_utama: false
            });
        }
    }, [selectedAddress, modalType]);

    const handleUpdateProfile = async () => {
        const newErrors: Record<string, string> = {};
        
        if (!formData.nama.trim()){
            newErrors.nama = "Nama lengkap wajib diisi!";
        }
        
        if (!formData.nomor_telp.trim()){
            newErrors.nomor_telp = "Nomor telepon wajib diisi!";
        } else if(/\D/.test(formData.nomor_telp)){
            newErrors.nomor_telp = "Nomor telepon tidak valid! Hanya boleh berisi angka.";
        } else if (formData.nomor_telp.length > 15){
            newErrors.nomor_telp = "Nomor telepon maksimal 15 digit!";
        }

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            return; 
        }
        
        setLoading(true);
        setErrors({});

        const { error } = await supabase
        .from('pengguna')
        .update({
            nama: formData.nama,
            nomor_telp: formData.nomor_telp,
            alamat: formData.alamat
        })
        .eq('email', profile.email);
        
        if (!error) {
            setProfile({ ...profile, ...formData });
            setModalType(null); // Tutup modal setelah simpan
            queryClient.invalidateQueries({ queryKey: ['currentUser'] });
            setShowSuccess(true);
            setTimeout(() => setShowSuccess(false), 3000);
        } else {
            toast.danger("Gagal memperbarui profil.");
        }
        setLoading(false);
    };

    // 1. Fungsi Ambil Daftar Alamat
    const fetchAddresses = async () => {
        if (!profile?.id) return;
        const { data, error } = await supabase
            .from('alamat_pengguna')
            .select('*')
            .eq('id_user', profile.id)
            .order('is_utama', { ascending: false });

        if (!error) setAddresses(data || []);
    };

    // Fetch Provinsi saat modal alamat dibuka
    useEffect(() => {
        if (modalType === 'alamat_form') {
            setDropdownLoading(prev => ({ ...prev, prov: true }));
            fetch(`https://www.emsifa.com/api-wilayah-indonesia/api/provinces.json`)
                .then(res => res.json())
                .then(data => {
                    setProvinces(data);
                    setDropdownLoading(prev => ({ ...prev, prov: false }));
                });
        }
    }, [modalType]);

    // 2. Fetch Kabupaten saat Provinsi Berubah
    useEffect(() => {
        if (addressFormData.provinsi) {
            // Cari ID berdasarkan Nama (karena API Emsifa butuh ID untuk fetch anak-anaknya)
            const provId = provinces.find(p => p.name === addressFormData.provinsi)?.id;
            if (provId) {
                setDropdownLoading(prev => ({ ...prev, kab: true }));
                fetch(`https://www.emsifa.com/api-wilayah-indonesia/api/regencies/${provId}.json`)
                    .then(res => res.json())
                    .then(data => {
                        setRegencies(data);
                        setDropdownLoading(prev => ({ ...prev, kab: false }));
                    });
            }
        } else {
            setRegencies([]);
        }
    }, [addressFormData.provinsi, provinces]);

    // 3. Fetch Kecamatan saat Kabupaten Berubah
    useEffect(() => {
        if (addressFormData.kota_kabupaten) {
            const kabId = regencies.find(r => r.name === addressFormData.kota_kabupaten)?.id;
            if (kabId) {
                setDropdownLoading(prev => ({ ...prev, kec: true }));
                fetch(`https://www.emsifa.com/api-wilayah-indonesia/api/districts/${kabId}.json`)
                    .then(res => res.json())
                    .then(data => {
                        setDistricts(data);
                        setDropdownLoading(prev => ({ ...prev, kec: false }));
                    });
            }
        } else {
            setDistricts([]);
        }
    }, [addressFormData.kota_kabupaten, regencies]);

    // 4. Fetch Kelurahan saat Kecamatan Berubah
    useEffect(() => {
        if (addressFormData.kecamatan) {
            const kecId = districts.find(d => d.name === addressFormData.kecamatan)?.id;
            if (kecId) {
                setDropdownLoading(prev => ({ ...prev, kel: true }));
                fetch(`https://www.emsifa.com/api-wilayah-indonesia/api/villages/${kecId}.json`)
                    .then(res => res.json())
                    .then(data => {
                        setVillages(data);
                        setDropdownLoading(prev => ({ ...prev, kel: false }));
                    });
            }
        } else {
            setVillages([]);
        }
    }, [addressFormData.kecamatan, districts]);

    // --- HELPER UNTUK HANDLE PERUBAHAN ---
    const handleRegionChange = (field: string, value: string) => {
        // Jika provinsi berubah, reset semua anak-anaknya di bawah
        if (field === 'provinsi') {
            setAddressFormData({
                ...addressFormData,
                provinsi: value,
                kota_kabupaten: '',
                kecamatan: '',
                kelurahan: ''
            });
        } else if (field === 'kota_kabupaten') {
            setAddressFormData({
                ...addressFormData,
                kota_kabupaten: value,
                kecamatan: '',
                kelurahan: ''
            });
        } else if (field === 'kecamatan') {
            setAddressFormData({
                ...addressFormData,
                kecamatan: value,
                kelurahan: ''
            });
        } else {
            setAddressFormData({ ...addressFormData, [field]: value });
        }
    };

    // 2. Fungsi Simpan (Tambah & Edit)
    const handleSaveAddress = async () => {
        // Validasi Sederhana
        const newErrors: Record<string, string> = {};
        if (!addressFormData.label_alamat) newErrors.label_alamat = "Label wajib diisi";
        if (!addressFormData.nama_penerima) newErrors.nama_penerima = "Nama wajib diisi";
        if (!addressFormData.alamat_lengkap) newErrors.alamat_lengkap = "Alamat lengkap wajib diisi";
        if (!addressFormData.provinsi) newErrors.provinsi = "Provinsi wajib diisi";
        if (!addressFormData.kota_kabupaten) newErrors.kota_kabupaten = "Kabupaten/Kota wajib diisi";
        if (!addressFormData.kecamatan) newErrors.kecamatan = "Kecamatan wajib diisi";
        if (!addressFormData.kelurahan) newErrors.kelurahan = "Kelurahan wajib diisi";

        // Validasi nomor telepon
        if (!addressFormData.nomor_telepon || !addressFormData.nomor_telepon.trim()){
            newErrors.nomor_telepon = "Nomor wajib diisi!";
        } else if (/\D/.test(addressFormData.nomor_telepon)){
            newErrors.nomor_telepon = "Wajib berupa angka!";
        } else if (addressFormData.nomor_telepon.length > 15){
            newErrors.nomor_telepon = "Maksimal 15 digit!";
        }

        // Validasi Kode Pos
        if (!addressFormData.kode_pos || !addressFormData.kode_pos.trim()) {
            newErrors.kode_pos = "Kode Pos wajib diisi!";
        } else if (/\D/.test(addressFormData.kode_pos)){
            newErrors.kode_pos = "Kode Pos wajib berupa angka!";
        } else if (addressFormData.kode_pos.length !== 5){
            newErrors.kode_pos = "Kode Pos tidak valid!";
        }

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            return;
        }

        setLoading(true);
        try {
            // Handle sinkronisasi alamat utama
            if (addressFormData.is_utama) {
                await supabase
                    .from('alamat_pengguna')
                    .update({ is_utama: false })
                    .eq('id_user', profile.id);
            }

            const payload = { ...addressFormData, id_user: profile.id };

            const { error } = selectedAddress 
                ? await supabase.from('alamat_pengguna').update(payload).eq('id_alamat', selectedAddress.id_alamat)
                : await supabase.from('alamat_pengguna').insert([payload]);

            if (error) throw error;

            setModalType('alamat_list');
            await fetchAddresses();
            setShowSuccess(true);
            setTimeout(() => setShowSuccess(false), 3000);
        } catch (err: any) {
            toast.danger("Error: " + err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteAddress = async () => {
        if (!selectedAddress) return;
        setLoading(true);
        try {
            const { error } = await supabase
                .from('alamat_pengguna')
                .delete()
                .eq('id_alamat', selectedAddress.id_alamat);

            if (error) throw error;
            setModalType('alamat_list');
            await fetchAddresses();
            setShowDeleteSuccess(true);
            setTimeout(() => setShowDeleteSuccess(false), 3000);
        } catch (err: any) {
            toast.danger("Gagal menghapus: " + err.message);
        } finally {
            setLoading(false);
            setShowWarning({ ...showWarning, active: false });
        }
    };

    // Fungsi untuk tombol X atau Overlay
    const handleCloseForm = () => {
        const isFormDirty = Object.values(addressFormData).some(value => value !== '' && value !== false);
        if (isFormDirty) {
            setShowWarning({ type: 'close', active: true });
        } else {
            setModalType('alamat_list');
        }
    };

    // Fungsi untuk tombol Hapus
    const triggerDelete = () => {
        setShowWarning({ type: 'hapus', active: true });
    };

    if (loading && !profile) {
        return (
            <div className="flex-1 flex items-center justify-center min-h-screen">
                <div className="w-10 h-10 border-4 border-[#064E3B] border-t-transparent rounded-full animate-spin"></div>
            </div>
        );
    }

    return (
        <main className="flex-1 p-6 sm:p-12 w-full bg-white">
        <header className="flex flex-col-reverse sm:flex-row justify-between items-start sm:items-center gap-2 sm:gap-0 mb-10">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#062F24] tracking-tight">Informasi Pribadi</h1>
            <Link href="/DashboardProduct" className="text-[#064E3B] font-bold text-sm hover:underline mb-2 sm:mb-0">
            ← Kembali ke Toko
            </Link>
        </header>

        {/* User Card */}
        <div className="relative overflow-hidden bg-gradient-to-r from-[#E8F5E9] via-[#F1F8E9] to-[#FFF8D6] p-6 rounded-2xl shadow-sm border border-[#D9EED9] flex flex-col sm:flex-row items-center gap-4 sm:gap-6 mb-8 text-center sm:text-left">
        <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-[#FFCC00]/20 pointer-events-none" aria-hidden />
        <div className="relative w-20 h-20 bg-gradient-to-br from-[#2A8A3A] to-[#14532D] ring-4 ring-[#FFCC00]/70 rounded-full flex items-center justify-center text-white text-3xl font-bold shrink-0 shadow-md">
            {profile?.nama?.charAt(0).toUpperCase() || 'U'}
        </div>
        
        <div className="relative flex-1">
            <h2 className="text-xl font-bold text-gray-800">{profile?.nama}</h2>
            <p className="text-gray-500 text-xs">
                Bergabung dengan Panganesia sejak {profile?.dibuat_pada ? new Date(profile.dibuat_pada).toLocaleDateString() : 'Invalid Date'}
            </p>
        </div>

        {/* BUNGKUS KEDUA STATS DALAM SATU CONTAINER FLEX AGAR SEJAJAR */}
        <div className="relative flex items-center h-12 shrink-0 bg-white/70 rounded-xl py-1">
            {/* Kolom Pesanan */}
            <div className="text-center px-6">
                <p className="text-xl font-black text-[#EA7A00] leading-none mb-1">
                    {stats.orders ?? 0}
                </p>
                <Link 
                    href="/profile/orders"
                    className="inline-block group cursor-pointer outline-none focus:outline-none"
                >
                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest transition-colors duration-200 group-hover:text-emerald-600">
                        Pesanan
                    </p>
                </Link>
            </div>

            {/* GARIS PEMBATAS VERTIKAL MANDIRI YANG PAS DI TENGAH */}
            <div className="w-[2px] h-12 bg-gray-200"></div>

            {/* Kolom Ulasan */}
            <div className="text-center px-6">
                <p className="text-xl font-black text-[#2A8A3A] leading-none mb-1">
                    {stats.reviews ?? 0}
                </p>
                <Link 
                    href="/review/history" 
                    className="inline-block group cursor-pointer outline-none focus:outline-none"
                >
                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest transition-colors duration-200 group-hover:text-emerald-600">
                        Ulasan
                    </p>
                </Link>
            </div>
        </div>
    </div>

        {/* Info Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Section: Personal Info */}
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 relative">
                <button 
                    onClick={handleOpenEditKontak}
                    className="absolute top-6 right-6 p-2 z-10 rounded-full transition-all duration-300 hover:scale-110 hover:bg-gray-100 group"
                    title="Edit Kontak"
                >
                    <Pencil className="w-5 h-5 text-gray-400 transition-colors group-hover:text-green-600" />
                </button>                
                <h3 className="font-bold text-gray-800 mb-6 flex items-center gap-2"><span className="w-1.5 h-5 rounded-full bg-[#2A8A3A]" aria-hidden />Informasi Pribadi</h3>
                <div className="space-y-4">
                    <div>
                        <p className="text-[10px] font-bold text-gray-400 uppercase">Nama Lengkap</p>
                        <p className="text-sm font-medium text-gray-700">{profile?.nama}</p>
                    </div>
                    <div>
                        <p className="text-[10px] font-bold text-gray-400 uppercase">Alamat Email</p>
                        <p className="text-sm font-medium text-gray-700">{profile?.email}</p>
                    </div>
                    <div>
                        <p className="text-[10px] font-bold text-gray-400 uppercase">Nomor Telepon</p>
                        <p className="text-sm font-medium text-gray-700">{profile?.nomor_telp || '-'}</p>
                    </div>
                </div>
            </div>

            {/* Section: Address */}
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 relative hover:border-green-500 transition group flex flex-col h-full">
                <h3 className="font-bold text-gray-800 mb-6 flex items-center gap-2"><span className="w-1.5 h-5 rounded-full bg-[#FFCC00]" aria-hidden />Alamat Pengiriman</h3>
                <div className="flex-1 space-y-4">
                    {addresses.length > 0 ? (
                        // Cari yang is_utama, kalau tidak ada ambil yang pertama
                        (() => {
                            const main = addresses.find(a => a.is_utama) || addresses[0];
                            return (
                                <div>
                                    <div className="flex items-center gap-2 mb-1">
                                        <p className="text-[10px] font-bold text-green-600 uppercase bg-green-50 px-2 py-0.5 rounded">
                                            {main.label_alamat} (Utama)
                                        </p>
                                    </div>
                                    <p className="text-sm font-bold text-gray-800">{main.nama_penerima}</p>
                                    <p className="text-xs text-gray-500 mb-2">{main.nomor_telepon}</p>
                                    <p className="text-sm font-medium text-gray-700 leading-relaxed line-clamp-2">
                                        {main.alamat_lengkap}
                                    </p>
                                </div>
                            )
                        })()
                    ) : (
                        <p className="text-sm text-gray-400 italic">Belum ada alamat. Klik untuk menambahkan.</p>
                    )}
                </div>

                <div className="mt-6 pt-4 border-t border-gray-50">
                    <button 
                        onClick={() => setModalType('alamat_list')}
                        className="w-full text-center text-sm font-bold text-[#064E3B] hover:text-green-700 transition flex items-center justify-center gap-1 group-hover:translate-x-1 duration-300"
                    >
                        Lihat Semua <span className="text-lg">❯</span>
                    </button>
                </div>
            </div>
        </div>

        {/* MODAL EDIT KONTAK */}
            {modalType === 'kontak' && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-3xl p-8 w-full max-w-md shadow-2xl">
                        <h2 className="text-xl font-bold text-gray-800 mb-6">Edit Kontak</h2>
                        <div className="space-y-4">
                            <div>
                                <label className="text-[10px] font-bold text-gray-400 uppercase">Nama Lengkap</label>
                                <input 
                                    type="text"
                                    className="w-full border rounded-xl px-4 py-3 mt-1 outline-none focus:ring-2 focus:ring-green-500 bg-white text-black font-semibold"
                                    value={formData.nama}
                                    onChange={(e) => {
                                        setFormData({...formData, nama: e.target.value});
                                        if (errors.nama) setErrors((prev) => { const { nama, ...rest } = prev; return rest; });
                                    }}
                                />
                                {errors.nama && <p className="text-red-500 text-xs mt-1 font-medium">{errors.nama}</p>}
                            </div>
                            <div>
                                <label className="text-[10px] font-bold text-gray-400 uppercase">Nomor Telepon</label>
                                <input 
                                    type='text'
                                    placeholder="Contoh: 08123456789"
                                    className="w-full border rounded-xl px-4 py-3 mt-1 outline-none focus:ring-2 focus:ring-green-500 bg-white text-black font-semibold"
                                    value={formData.nomor_telp}
                                    onChange={(e) => {
                                        setFormData({...formData, nomor_telp: e.target.value});
                                        if (errors.nomor_telp) setErrors((prev) => { const { nomor_telp, ...rest } = prev; return rest; });
                                    }}
                                />
                                {errors.nomor_telp && <p className="text-red-500 text-xs mt-1 font-medium">{errors.nomor_telp}</p>}
                            </div>
                        </div>
                        <div className="flex gap-3 mt-8">
                            <button onClick={() => {
                                setModalType(null);
                                setErrors({});
                            }} 
                            className="flex-1 py-3 text-gray-400 font-bold transition-colors hover:text-red-600">Batal</button>
                            <button onClick={handleUpdateProfile} className="flex-1 py-3 bg-[#064E3B] text-white rounded-xl font-bold transition-all hover:brightness-125 active:scale-95">Simpan</button>
                        </div>
                    </div>
                </div>
            )}

        {/* MODAL LIST ALAMAT */}
            {modalType === 'alamat_list' && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl flex flex-col max-h-[85vh]">
                        <div className="p-6 border-b flex justify-between items-center">
                            <h2 className="text-xl font-bold text-gray-800">Alamat Saya</h2>
                            <button onClick={() => setModalType(null)} className="text-2xl text-gray-400">&times;</button>
                        </div>
                        
                        <div className="p-6 overflow-y-auto space-y-4">
                            <button 
                                onClick={() => { setSelectedAddress(null); setModalType('alamat_form'); }}
                                className="w-full py-3 border-2 border-dashed border-green-600 rounded-2xl text-green-700 font-bold hover:bg-green-50"
                            >
                                + Tambah Alamat Baru
                            </button>

                            {addresses.map((addr) => (
                                <div key={addr.id_alamat} className={`p-4 rounded-2xl border-2 transition ${addr.is_utama ? 'border-green-600 bg-green-50' : 'border-gray-100'}`}>
                                    <div className="flex justify-between items-start">
                                        <div className="flex-1">
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="text-[10px] font-bold uppercase bg-gray-200 px-2 py-0.5 rounded text-gray-600">{addr.label_alamat}</span>
                                                {addr.is_utama && <span className="text-[10px] font-bold text-green-700 uppercase">Utama</span>}
                                            </div>
                                            <p className="font-bold text-gray-800">{addr.nama_penerima}</p>
                                            <p className="text-xs text-gray-500">{addr.nomor_telepon}</p>
                                            <p className="text-sm font-medium text-gray-700 mt-2">{addr.alamat_lengkap}</p>
                                            <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                                                {addr.kelurahan && `Kel. ${addr.kelurahan}, `}
                                                {addr.kecamatan && `Kec. ${addr.kecamatan}, `}
                                                <br />
                                                {addr.kota_kabupaten && `${addr.kota_kabupaten}, `}
                                                {addr.provinsi && `${addr.provinsi}`}
                                                {addr.kode_pos && ` - ${addr.kode_pos}`}
                                            </p>
                                        </div>
                                        <div className="flex flex-col gap-2 ml-4">
                                            <button 
                                                onClick={() => { setSelectedAddress(addr); setModalType('alamat_form'); }}
                                                className="text-xs font-bold text-blue-600 hover:underline"
                                            >
                                                EDIT
                                            </button>
                                            {/* Tombol hapus dan jadikan utama bisa ditaruh di sini */}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL FORM ALAMAT (TAMBAH/EDIT) */}
            {modalType === 'alamat_form' && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[60] p-4"
                    onClick={(e) => { if (e.target === e.currentTarget) handleCloseForm(); }}>
                    <div className="bg-white rounded-3xl p-8 w-full max-w-lg shadow-2xl overflow-y-auto max-h-[90vh] relative animate-in fade-in zoom-in duration-200"
                        onClick={(e) => e.stopPropagation()}>
                        <button 
                            onClick={handleCloseForm}
                            className="absolute top-5 right-5 w-10 h-10 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-all z-10"
                            title="Tutup">
                            <span className="text-2xl leading-none">&times;</span>
                        </button>

                        <h2 className="text-xl font-bold text-gray-800 mb-6">
                            {selectedAddress ? "Edit Alamat" : "Tambah Alamat Baru"}
                        </h2>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Label: Rumah/Kantor */}
                            <div className="md:col-span-2">
                                <label className="text-[10px] font-bold text-gray-400 uppercase">
                                    Label Alamat<span className="text-red-500">*</span>
                                </label>
                                {/* Pesan Error di Sebelah Kanan Label */}
                                {errors.label_alamat && (
                                    <span className="text-[10px] text-red-500 font-bold animate-pulse">
                                        {errors.label_alamat}
                                    </span>
                                )}
                                <input 
                                    type="text" 
                                    placeholder="Contoh: Rumah/Kantor" 
                                    className={`w-full border rounded-xl px-4 py-3 bg-white text-black font-semibold outline-none transition-all ${
                                        errors.label_alamat 
                                            ? 'border-red-500 bg-red-50 focus:ring-1 focus:ring-red-200' 
                                            : 'border-gray-200 focus:ring-2 focus:ring-green-500'
                                    }`}
                                    value={addressFormData.label_alamat} 
                                    onChange={(e) => {
                                        setAddressFormData({...addressFormData, label_alamat: e.target.value});
                                        if (errors.label_alamat) setErrors({...errors, label_alamat: ''}); 
                                    }}
                                />
                            </div>
                            
                            {/* Nama Penerima */}
                            <div>
                                <label className="text-[10px] font-bold text-gray-400 uppercase">
                                    Nama Penerima<span className="text-red-500">*</span>
                                </label>
                                {errors.nama_penerima && (
                                    <span className="text-[10px] text-red-500 font-bold animate-pulse">
                                        {errors.nama_penerima}
                                    </span>
                                )}
                                <input 
                                    type="text" 
                                    className={`w-full border rounded-xl px-4 py-3 bg-white text-black font-semibold outline-none transition-all ${
                                        errors.nama_penerima 
                                            ? 'border-red-500 bg-red-50 focus:ring-1 focus:ring-red-200' 
                                            : 'border-gray-200 focus:ring-2 focus:ring-green-500'
                                    }`}                                    
                                    value={addressFormData.nama_penerima} 
                                    onChange={(e) => {
                                        setAddressFormData({...addressFormData, nama_penerima: e.target.value});
                                        if (errors.nama_penerima) setErrors({...errors, nama_penerima: ''}); 
                                    }}
                                />
                            </div>

                            {/* No Telp */}
                            <div>
                                <label className="text-[10px] font-bold text-gray-400 uppercase">
                                    Nomor Telepon<span className="text-red-500">*</span>
                                </label>
                                {errors.nomor_telepon && (
                                    <span className="text-[10px] text-red-500 font-bold animate-pulse">
                                        {errors.nomor_telepon}
                                    </span>
                                )}
                                <input 
                                    type="text" 
                                    className={`w-full border rounded-xl px-4 py-3 bg-white text-black font-semibold outline-none transition-all ${
                                        errors.nomor_telepon 
                                            ? 'border-red-500 bg-red-50 focus:ring-1 focus:ring-red-200' 
                                            : 'border-gray-200 focus:ring-2 focus:ring-green-500'
                                    }`}                                    
                                    value={addressFormData.nomor_telepon} 
                                    onChange={(e) => {
                                        setAddressFormData({...addressFormData, nomor_telepon: e.target.value});
                                        if (errors.nomor_telepon) setErrors({...errors, nomor_telepon: ''}); 
                                    }}                                
                                />
                            </div>

                            {/* Alamat Lengkap */}
                            <div className="md:col-span-2">
                                <label className="text-[10px] font-bold text-gray-400 uppercase">
                                    Alamat Lengkap<span className="text-red-500">*</span>
                                </label>
                                {errors.alamat_lengkap && (
                                    <span className="text-[10px] text-red-500 font-bold animate-pulse">
                                        {errors.alamat_lengkap}
                                    </span>
                                )}
                                <textarea 
                                    placeholder="Nama jalan, nomor rumah, blok, dll"
                                    className={`w-full border rounded-xl px-4 py-3 mt-1 bg-white text-black font-semibold outline-none transition-all ${
                                        errors.alamat_lengkap
                                            ? 'border-red-500 bg-red-50 focus:ring-1 focus:ring-red-200'
                                            : 'border-gray-200 focus:ring-2 focus:ring-2 focus:ring-green-500 h-24 resize-none'
                                    }`}
                                    value={addressFormData.alamat_lengkap} 
                                    onChange={(e) => {
                                        setAddressFormData({...addressFormData, alamat_lengkap: e.target.value});
                                        if (errors.alamat_lengkap) setErrors({...errors, alamat_lengkap: ''}); 
                                    }}                                
                                />
                            </div>

                            {/* Kota & Kode Pos */}
                            <div>
                                <label className="text-[10px] font-bold text-gray-400 uppercase">
                                    Provinsi <span className="text-red-500">*</span>
                                </label>
                                {/* Pesan Error di Sebelah Kanan Label */}
                                {errors.provinsi && (
                                    <span className="text-[10px] text-red-500 font-bold animate-pulse">
                                        {errors.provinsi}
                                    </span>
                                )}
                                <select 
                                    className="w-full border rounded-xl px-4 py-3 bg-white text-black font-semibold outline-none border-gray-200 focus:ring-2 focus:ring-green-500 appearance-none"
                                    value={addressFormData.provinsi}
                                    onChange={(e) => handleRegionChange('provinsi', e.target.value)}
                                >
                                    <option value="">{dropdownLoading.prov ? 'Memuat...' : 'Pilih Provinsi'}</option>
                                    {provinces.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                                </select>
                            </div>

                            <div>
                                <label className={`text-[10px] font-bold uppercase transition-colors ${!addressFormData.provinsi ? 'text-gray-300' : 'text-gray-400'}`}>
                                    Kota/Kabupaten <span className="text-red-500">*</span>
                                </label>
                                {/* Pesan Error di Sebelah Kanan Label */}
                                {errors.kota_kabupaten && (
                                    <span className="text-[8px] text-red-500 font-bold animate-pulse">
                                        {errors.kota_kabupaten}
                                    </span>
                                )}
                                <select 
                                    disabled={!addressFormData.provinsi || dropdownLoading.kab}
                                    className="w-full border rounded-xl px-4 py-3 font-semibold outline-none transition-all duration-200
                                            /* Kondisi Aktif */
                                            bg-white text-black border-gray-200 focus:ring-2 focus:ring-green-500 cursor-pointer
                                            /* Kondisi Disabled (Mati) */
                                            disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed disabled:opacity-70"
                                        value={addressFormData.kota_kabupaten}
                                        onChange={(e) => handleRegionChange('kota_kabupaten', e.target.value)}
                                    >
                                    <option value="">{dropdownLoading.kab ? 'Memuat...' : 'Pilih Kota/Kab'}</option>
                                    {regencies.map(r => <option key={r.id} value={r.name}>{r.name}</option>)}
                                </select>
                            </div>

                            <div>
                                <label className={`text-[10px] font-bold uppercase transition-colors ${!addressFormData.kota_kabupaten ? 'text-gray-300' : 'text-gray-400'}`}>
                                    Kecamatan <span className="text-red-500">*</span>
                                </label>
                                {/* Pesan Error di Sebelah Kanan Label */}
                                {errors.kecamatan && (
                                    <span className="text-[10px] text-red-500 font-bold animate-pulse">
                                        {errors.kecamatan}
                                    </span>
                                )}
                                <select 
                                    disabled={!addressFormData.kota_kabupaten || districts.length === 0 || dropdownLoading.kec}
                                    className="w-full border rounded-xl px-4 py-3 font-semibold outline-none transition-all duration-200
                                                bg-white text-black border-gray-200 focus:ring-2 focus:ring-green-500 cursor-pointer
                                                disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed disabled:opacity-70"
                                    value={addressFormData.kecamatan}
                                    onChange={(e) => handleRegionChange('kecamatan', e.target.value)}
                                >
                                    <option value="">{dropdownLoading.kec ? 'Memuat...' : 'Pilih Kecamatan'}</option>
                                    {districts.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
                                </select>
                            </div>

                            <div>
                                <label className="text-[10px] font-bold text-gray-400 uppercase">
                                    Kelurahan <span className="text-red-500">*</span>
                                </label>
                                {/* Pesan Error di Sebelah Kanan Label */}
                                {errors.kelurahan && (
                                    <span className="text-[10px] text-red-500 font-bold animate-pulse">
                                        {errors.kelurahan}
                                    </span>
                                )}
                                <select 
                                    disabled={!addressFormData.kecamatan || dropdownLoading.kel}
                                    className="w-full border rounded-xl px-4 py-3 font-semibold outline-none transition-all duration-200
                                        bg-white text-black border-gray-200 focus:ring-2 focus:ring-green-500 cursor-pointer
                                        disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed disabled:opacity-70"
                                    value={addressFormData.kelurahan}
                                    onChange={(e) => handleRegionChange('kelurahan', e.target.value)}
                                >
                                    <option value="">{dropdownLoading.kel ? 'Memuat...' : 'Pilih Kelurahan'}</option>
                                    {villages.map(v => <option key={v.id} value={v.name}>{v.name}</option>)}
                                </select>
                            </div>

                            <div>
                                <label className="text-[10px] font-bold text-gray-400 uppercase">
                                    Kode Pos <span className="text-red-500">*</span>
                                </label>
                                {errors.kode_pos && (
                                    <span className="text-[10px] text-red-500 font-bold animate-pulse">
                                        {errors.kode_pos}
                                    </span>
                                )}
                                <input 
                                    type="text" 
                                    className={`w-full border rounded-xl px-4 py-3 bg-white text-black font-semibold outline-none transition-all ${
                                        errors.kode_pos 
                                            ? 'border-red-500 bg-red-50 focus:ring-1 focus:ring-red-200' 
                                            : 'border-gray-200 focus:ring-2 focus:ring-green-500'
                                    }`}                                    
                                    value={addressFormData.kode_pos} 
                                    onChange={(e) => {
                                        setAddressFormData({...addressFormData, kode_pos: e.target.value});
                                        if (errors.kode_pos) setErrors({...errors, kode_pos: ''}); 
                                    }}                                
                                />
                            </div>
                        </div>

                        {/* Checkbox Utama */}
                        <div className="flex items-center gap-2 mt-6">
                            <input 
                                type="checkbox" 
                                id="is_utama" 
                                checked={addressFormData.is_utama} 
                                onChange={(e) => setAddressFormData({...addressFormData, is_utama: e.target.checked})}
                                className="w-4 h-4 accent-green-600" 
                            />
                            <label htmlFor="is_utama" className="text-sm font-bold text-gray-700 cursor-pointer">Jadikan Alamat Utama</label>
                        </div>

                        {/* ACTION BUTTONS */}
                        <div className="flex flex-col-reverse sm:flex-row gap-3 mt-8">
                            {/* TOMBOL HAPUS (Hanya muncul jika sedang EDIT) */}
                            {selectedAddress && (
                                <button 
                                    onClick={triggerDelete}
                                    className="w-full sm:flex-1 py-3.5 text-red-600 border border-red-200 rounded-xl font-bold bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-300 transition-all duration-200 cursor-pointer"
                                >
                                    Hapus Alamat
                                </button>
                            )}
                            
                            <button 
                                onClick={handleSaveAddress} 
                                className="w-full sm:flex-1 py-3.5 bg-[#064E3B] text-white rounded-xl font-bold hover:bg-[#043427] transform hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 shadow-md hover:shadow-lg cursor-pointer"
                            >
                                {loading ? 'Menyimpan...' : 'Simpan Alamat'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* NOTIFIKASI SUKSES (TOAST) */}
            {showSuccess && (
                <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-md animate-in fade-in slide-in-from-top-10 duration-500" role="status" aria-live="polite">
                    <div className="bg-[#DCFCE7] text-[#14532D] px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 border-2 border-[#4ADE80]">
                        <span className="text-xl">✅</span>
                        <div className="flex flex-col">
                            <p className="font-bold text-sm">Berhasil!</p>
                            <p className="text-xs text-[#166534]">Profil Panganesia kamu telah diperbarui.</p>
                        </div>
                    </div>
                </div>
            )}

            {showDeleteSuccess && (
                <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-md animate-in fade-in slide-in-from-top-10 duration-500" role="status" aria-live="polite">
                    <div className="bg-[#DCFCE7] text-[#14532D] px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 border-2 border-[#4ADE80]">
                        <span className="text-xl">✅</span>
                        <div className="flex flex-col">
                            <p className="font-bold text-sm">Berhasil!</p>
                            <p className="text-xs text-[#166534]">Alamat anda berhasil dihapus.</p>
                        </div>
                    </div>
                </div>
            )}
            
            {showWarning.active && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-[100] p-4 animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl p-8 w-full max-w-sm shadow-2xl text-center animate-in zoom-in-95 duration-200">
                        {/* Icon Warning */}
                        <div className={`w-20 h-20 mx-auto rounded-full flex items-center justify-center text-4xl mb-6 ${showWarning.type === 'hapus' ? 'bg-red-50' : 'bg-orange-50'}`}>
                            {showWarning.type === 'hapus' ? '🗑️' : '⚠️'}
                        </div>

                        <h3 className="text-xl font-bold text-gray-800 mb-2">
                            {showWarning.type === 'hapus' ? 'Hapus Alamat?' : 'Simpan Perubahan?'}
                        </h3>
                        <p className="text-gray-500 text-sm mb-8">
                            {showWarning.type === 'hapus' 
                                ? 'Alamat yang dihapus tidak dapat dikembalikan. Yakin ingin melanjutkan?' 
                                : 'Kamu memiliki perubahan yang belum disimpan. Yakin ingin keluar?'}
                        </p>

                        <div className="flex flex-col gap-3">
                            <button 
                                onClick={async () => {
                                    if (showWarning.type === 'hapus') {
                                        await handleDeleteAddress(); // Pastikan handleDeleteAddress tidak pakai confirm() lagi di dalamnya
                                    } else {
                                        setModalType('alamat_list');
                                    }
                                    setShowWarning({ ...showWarning, active: false });
                                }}
                                className={`w-full py-4 rounded-2xl font-bold text-white transition shadow-lg ${showWarning.type === 'hapus' ? 'bg-red-600 hover:bg-red-700' : 'bg-[#064E3B] hover:bg-[#053d2e]'}`}
                            >
                                {showWarning.type === 'hapus' ? 'Ya, Hapus Sekarang' : 'Ya, Keluar Tanpa Simpan'}
                            </button>
                            
                            <button 
                                onClick={() => setShowWarning({ ...showWarning, active: false })}
                                className="w-full py-4 text-gray-400 font-bold hover:text-gray-600 transition"
                            >
                                Batalkan
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </main>
    );
}