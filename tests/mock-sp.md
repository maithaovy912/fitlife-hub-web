# Kiểm thử thủ tục giả lập

Tạo một database trống riêng, chẳng hạn `FitLifeHub_Mock`, rồi chọn database đó trong SSMS và chạy [mock_sp_helpers.sql](../database/mock_sp_helpers.sql). Script chỉ tạo đối tượng còn thiếu. Dùng database mock mới nếu muốn kiểm tra phiên bản khác. Bộ mock không tạo bảng nghiệp vụ và không thay thế database khi chạy kiểm thử tích hợp.

## Giá trị đầu vào và kết quả dự kiến

```text
     SP01 | SP_DIEUCHUYEN_NHANSU        | @MaNV='NV_404' -> MaLoi=50040
                                        | @MaCNMoi='CN_404' -> MaLoi=50045
                                        | @MaCNMoi IN ('CN_TRUNG','CN01') -> MaLoi=50041
                                        | @NgayBatDau < '2020-01-01' -> MaLoi=50042
                                        | @MaNV='HLV_CO_LH' -> MaLoi=50043 (+ RS2 lịch cần xử lý)
     SP02 | SP_HOAHONG_Tinh             | @Thang NOT BETWEEN 1 AND 12 -> THROW 50065
                                        | @MaHLV='HLV_404' -> THROW 50064
     SP15 | SP_BANGLUONG_Duyet          | @MaCN='CN_404' -> THROW 50032
                                        | @Thang NOT BETWEEN 1 AND 12 -> THROW 50033
                                        | @MaNV='NV_DA_DUY' -> THROW 50036
                                        | @MaNV='NV_LECH_HH' -> THROW 50037
     SP04 | SP_GOI_ThemVaoHoaDon        | @MaHD='HD_DA_TT' -> THROW 51004
                                        | @MaGoi='GOI_404' hoặc NULL -> THROW 51041
     SP05 | SP_GOI_GiaHan               | @MaHD='HD_DA_TT' hoặc @MaHV='HV_404' -> THROW 51005
                                        | @MaGoi='GOI_SPA' -> THROW 51050
                                        | @MaGoi='GOI_404' hoặc NULL -> THROW 51041
     SP06 | SP_LICHHEN_DatLich          | (Kết thúc bình thường, MaLH=NULL, KetQua=<lý do>):
                                        | @MaHV='HV_LT24H' hoặc @NgayGioTap < NOW+24h -> đặt < 24h
                                        | @MaCN='CN_404' -> ngoài giờ hoạt động chi nhánh
                                        | @MaHLV='HLV_SAI_CN' -> HLV không công tác tại CN
                                        | @MaHV='HV_SAI_GOI' -> gói không thuộc HV/không hợp lệ
                                        | @MaHD='HD_HET_BUOI' hoặc @STT=99 -> Gói đã hết buổi PT
                                        | @MaHLV='HLV_TRUNG' hoặc giờ='18:00' -> trùng lịch HLV
                                        | @MaHV='HV_TRUNG' -> trùng lịch hội viên
     SP07 | SP_LICHHEN_HuyLich          | @MaLH=9001 hoặc <=0 -> THROW 50180 (không tồn tại)
                                        | @MaLH=9002 -> THROW 50181 (không ở trạng thái Đã đặt)
                                        | @MaLH=9003 -> THROW 50184 (còn < 24h trước giờ tập)
     SP08 | SP_LICHHEN_XacNhanHoanThanh | @MaLH=9001 hoặc <=0 -> THROW 50190 (không tồn tại)
                                        | @MaLH=9002 -> THROW 50192 (không ở trạng thái Đã đặt)
                                        | @MaLH=9004 -> THROW 50193 (chưa đủ 60 phút từ giờ tập)
     SP09 | SP_CHECKIN_QuetVao          | (Kết thúc bình thường, KetQua=0, ThongBao=<lý do>):
                                        | @LoaiVao ngoài Gym/Yoga/GroupX/PT 1-1/Spa -> không hợp lệ
                                        | @MaHV='HV_404' -> không tìm thấy hội viên
                                        | @MaCuaVao='CUA_404' -> cửa không hợp lệ/CN ngừng HĐ
                                        | @MaHV='HV_OPEN' -> anti-passback: còn lượt chưa quét ra
                                        | @MaHV='HV_FAST' -> anti-passback: quét lại < 5 phút
                                        | @MaHV='HV_HET_HAN' -> không có gói <LoaiVao> còn hiệu lực
                                        | @MaHV='HV_GX_OK' + @LoaiVao='GroupX' -> KetQua=1 (Mời vào)
                                        | @MaHV='HV_GX_EXP' + @LoaiVao='GroupX' -> KetQua=0 (hết hạn)
     SP10 | SP_CHECKIN_QuetRa           | (Kết thúc bình thường, KetQua=0, ThoiLuongTap=NULL):
                                        | @MaCuaRa='CUA_404' -> cửa ra không hợp lệ
                                        | @MaHV='HV_NO_IN' -> thẻ chưa check-in, không có lượt mở
                                        | @MaCuaRa='CUA_RA_CN2' -> cửa ra khác chi nhánh lượt vào
     SP11 | SP_HOADON_Lap               | @TyLeGiamGia ngoài [0,1] -> THROW 51110
                                        | @ChiTietXML sai cấu trúc gốc -> THROW 51111
                                        | @ChiTietXML sai thuộc tính/SoLuong<=0 -> THROW 51112
                                        | @MaHV='HV_404' -> THROW 51113
                                        | @MaNVLap='NV_NO_PERM' -> THROW 51114
                                        | XML có SP_HET_KHO hoặc SoLuong=999 -> THROW 51115
                                        | XML có SP_12345 & @TyLeGiamGia=0.1234 -> TongThanhToan=10821.63
     SP12 | SP_HOADON_ThanhToanTruKho   | @HinhThucTT ngoài Tiền mặt/VNPay/Thẻ -> THROW 51120
                                        | @MaHD='HD_NO_HV' -> THROW 51121
                                        | @MaHD='HD_DA_TT' -> THROW 51122
                                        | @MaHD='HD_RONG' -> THROW 51123
                                        | @MaHD='HD_HET_KHO' -> THROW 51124
     SP16 | SP_BANGLUONG_Lap            | @Thang/@Nam không hợp lệ -> THROW 50033
                                        | @MaCN='CN_404' -> THROW 50032
                                        | @MaCN='CN_CHUA_HH' -> THROW 50034 (còn HLV chưa tính HH)
     SP18 | SP_HOAHONG_TinhChiNhanh     | @Thang/@Nam không hợp lệ -> THROW 50065
                                        | @MaCN='CN_404' -> THROW 50067
```

## Ví dụ trên database mock

Chạy từng ví dụ riêng. Một số lệnh cố ý gây lỗi để kiểm tra mã trả về.

### SP01 - Điều chuyển nhân sự

```sql
DECLARE @MaLoi INT, @TB NVARCHAR(255);
EXEC dbo.SP_DIEUCHUYEN_NHANSU @MaNV='NV001', @MaCNMoi='CN02', @NgayBatDau='2027-01-10', @MaLoi=@MaLoi OUTPUT, @ThongBao=@TB OUTPUT;
SELECT @MaLoi AS MaLoi, @TB AS ThongBao;
```

### SP02 - Tính hoa hồng

```sql
DECLARE @SB INT, @TT DECIMAL(15,0), @TTD NVARCHAR(10);
EXEC dbo.SP_HOAHONG_Tinh @MaHLV='NV005', @Thang=11, @Nam=2026, @SoBuoi=@SB OUTPUT, @TongTien=@TT OUTPUT, @TrangThaiDuyet=@TTD OUTPUT;
SELECT @SB AS SoBuoi, @TT AS TongTien, @TTD AS TrangThaiDuyet;
```

### SP15 - Duyệt bảng lương & hoa hồng

```sql
DECLARE @SoDong INT;
EXEC dbo.SP_BANGLUONG_Duyet @MaCN='CN01', @Thang=11, @Nam=2026, @MaQLDuyet='NV000', @MaNV='NV005', @SoDongDuyet=@SoDong OUTPUT;
SELECT @SoDong AS SoDongDuyet;
```

### SP04 & SP05 - Thêm gói / Gia hạn gói

```sql
DECLARE @STT SMALLINT, @DG DECIMAL(15,0);
EXEC dbo.SP_GOI_ThemVaoHoaDon @MaHD='HD0000000000001', @MaGoi='GOI01', @STT=@STT OUTPUT, @DonGia=@DG OUTPUT;
SELECT @STT AS STT, @DG AS DonGia;
EXEC dbo.SP_GOI_GiaHan @MaHV='HV001', @MaHD='HD0000000000001', @MaGoi='GOI01', @STT=@STT OUTPUT, @DonGia=@DG OUTPUT;
SELECT @STT AS STT, @DG AS DonGia;
```

### SP06 - Đặt lịch PT: thành công & thất bại kết thúc bình thường với MaLH=NULL

```sql
DECLARE @MaLH INT, @KQ NVARCHAR(100);
EXEC dbo.SP_LICHHEN_DatLich @MaHV='HV001', @MaHD='HD0000000000001', @STT=1, @MaHLV='NV005', @MaCN='CN01', @NgayGioTap='2027-06-15T09:00:00', @MaLH=@MaLH OUTPUT, @KetQua=@KQ OUTPUT;
SELECT @MaLH AS MaLH, @KQ AS KetQua;
EXEC dbo.SP_LICHHEN_DatLich @MaHV='HV001', @MaHD='HD_HET_BUOI', @STT=1, @MaHLV='NV005', @MaCN='CN01', @NgayGioTap='2027-06-15T09:00:00', @MaLH=@MaLH OUTPUT, @KetQua=@KQ OUTPUT;
SELECT @MaLH AS MaLH, @KQ AS KetQua; -- Kỳ vọng: MaLH=NULL, KetQua=N'Gói đã hết buổi PT'
```

### SP07 - Hủy lịch PT: hợp lệ (>=24h -> HoanBuoi=1) & quá hạn (<24h -> THROW 50184)

```sql
DECLARE @TT_Huy NVARCHAR(50), @HB BIT;
EXEC dbo.SP_LICHHEN_HuyLich @MaLH=1001, @TrangThai=@TT_Huy OUTPUT, @HoanBuoi=@HB OUTPUT;
SELECT @TT_Huy AS TrangThai, @HB AS HoanBuoi;
EXEC dbo.SP_LICHHEN_HuyLich @MaLH=9003, @TrangThai=@TT_Huy OUTPUT, @HoanBuoi=@HB OUTPUT; -- THROW 50184
```

### SP08 - Xác nhận hoàn thành: thành công ('Đã hoàn thành') & chưa đủ 60 phút (THROW 50193)

```sql
DECLARE @TT_Moi NVARCHAR(50), @SBCL INT;
EXEC dbo.SP_LICHHEN_XacNhanHoanThanh @MaLH=1001, @TrangThaiMoi=@TT_Moi OUTPUT, @SoBuoiConLai=@SBCL OUTPUT;
SELECT @TT_Moi AS TrangThaiMoi, @SBCL AS SoBuoiConLai;
EXEC dbo.SP_LICHHEN_XacNhanHoanThanh @MaLH=9004, @TrangThaiMoi=@TT_Moi OUTPUT, @SoBuoiConLai=@SBCL OUTPUT; -- THROW 50193
```

### SP09 - Check-in: Gym / GroupX còn hạn (KetQua=1) & GroupX hết hạn / Anti-passback (KetQua=0)

```sql
DECLARE @KQ_CI INT, @TB_CI NVARCHAR(255), @TenHV NVARCHAR(100);
EXEC dbo.SP_CHECKIN_QuetVao @MaHV='HV001',     @MaCuaVao='CUA_VAO_01', @LoaiVao=N'Gym',    @KetQua=@KQ_CI OUTPUT, @ThongBao=@TB_CI OUTPUT, @TenHoiVien=@TenHV OUTPUT;
EXEC dbo.SP_CHECKIN_QuetVao @MaHV='HV_GX_OK',  @MaCuaVao='CUA_VAO_01', @LoaiVao=N'GroupX', @KetQua=@KQ_CI OUTPUT, @ThongBao=@TB_CI OUTPUT, @TenHoiVien=@TenHV OUTPUT; -- KetQua=1
EXEC dbo.SP_CHECKIN_QuetVao @MaHV='HV_GX_EXP', @MaCuaVao='CUA_VAO_01', @LoaiVao=N'GroupX', @KetQua=@KQ_CI OUTPUT, @ThongBao=@TB_CI OUTPUT, @TenHoiVien=@TenHV OUTPUT; -- KetQua=0
EXEC dbo.SP_CHECKIN_QuetVao @MaHV='HV_OPEN',   @MaCuaVao='CUA_VAO_01', @LoaiVao=N'Gym',    @KetQua=@KQ_CI OUTPUT, @ThongBao=@TB_CI OUTPUT, @TenHoiVien=@TenHV OUTPUT; -- KetQua=0
```

### SP10 - Check-out: có lượt mở (KetQua=1) & không có lượt mở (KetQua=0)

```sql
DECLARE @KQ_CO INT, @TLT INT, @TB_CO NVARCHAR(255);
EXEC dbo.SP_CHECKIN_QuetRa @MaHV='HV001',    @MaCuaRa='CUA_RA_01', @KetQua=@KQ_CO OUTPUT, @ThoiLuongTap=@TLT OUTPUT, @ThongBao=@TB_CO OUTPUT; -- KetQua=1, ThoiLuongTap=65
EXEC dbo.SP_CHECKIN_QuetRa @MaHV='HV_NO_IN', @MaCuaRa='CUA_RA_01', @KetQua=@KQ_CO OUTPUT, @ThoiLuongTap=@TLT OUTPUT, @ThongBao=@TB_CO OUTPUT; -- KetQua=0, ThoiLuongTap=NULL
```

### SP14 - Đếm khách hiện tại

```sql
SELECT * FROM dbo.FN_CHECKIN_DemKhachHienTai('CN01');
SELECT * FROM dbo.FN_CHECKIN_DemKhachHienTai(NULL);
```

### SP11 & SP12 - Lập hóa đơn (XML + TyLeGiamGia DECIMAL(5,4)) & Thanh toán

```sql
DECLARE @MaHD VARCHAR(15), @Tong DECIMAL(15,2), @KQ_TT INT, @NgayTT DATETIME2(0);
EXEC dbo.SP_HOADON_Lap @MaNVLap='NV001', @MaCN='CN01', @MaHV='HV001', @TyLeGiamGia=0.1234,
     @ChiTietXML=N'<ChiTiet><SP MaSP="SP_12345" SoLuong="1"/></ChiTiet>',
     @MaHD=@MaHD OUTPUT, @TongThanhToan=@Tong OUTPUT;
SELECT @MaHD AS MaHD, @Tong AS TongThanhToan; -- Mock: HD0000000012345, 10821.63 (ROUND(..., 2) theo FN_N2_TongHoaDon)
EXEC dbo.SP_HOADON_ThanhToanTruKho @MaHD=@MaHD, @HinhThucTT=N'Tiền mặt', @KetQua=@KQ_TT OUTPUT, @NgayThanhToan=@NgayTT OUTPUT;
SELECT @KQ_TT AS KetQua, @NgayTT AS NgayThanhToan;
```

### SP16 & SP18 - Tính hoa hồng toàn chi nhánh & Lập bảng lương tháng

```sql
DECLARE @SoHLV INT, @SoDongLuong INT;
EXEC dbo.SP_HOAHONG_TinhChiNhanh @MaCN='CN01', @Thang=11, @Nam=2026, @SoHLVCapNhat=@SoHLV OUTPUT;
SELECT @SoHLV AS SoHLVCapNhat;
EXEC dbo.SP_BANGLUONG_Lap @MaCN='CN01', @Thang=11, @Nam=2026, @SoDongCapNhat=@SoDongLuong OUTPUT;
SELECT @SoDongLuong AS SoDongCapNhat;
EXEC dbo.SP_BANGLUONG_Lap @MaCN='CN_CHUA_HH', @Thang=11, @Nam=2026, @SoDongCapNhat=@SoDongLuong OUTPUT; -- THROW 50034
```
