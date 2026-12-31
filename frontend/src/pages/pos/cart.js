export function roundVnd2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

// Mỗi lượt mua gói cần một dòng riêng trong hóa đơn.
export function buildCreatePayload(selectedMember, user, normalizedRatio, cartProducts, cartPackages) {
  const goiExpanded = [];
  cartPackages.forEach((p) => {
    for (let i = 0; i < p.soLuong; i += 1) {
      goiExpanded.push({ maGoi: p.maGoi });
    }
  });
  return {
    maHV: selectedMember.maHV,
    maCN: user?.maCN,
    tyLeGiamGia: normalizedRatio,
    sanPham: cartProducts.map((p) => ({ maSP: p.maSP, soLuong: p.soLuong })),
    goi: goiExpanded,
  };
}
