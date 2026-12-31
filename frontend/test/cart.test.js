import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCreatePayload, roundVnd2 } from '../src/pages/pos/cart.js';

test('Một dòng sản phẩm giữ số lượng, mỗi lượt mua gói tạo một dòng', () => {
  const products = [{ maSP: 'SP01', soLuong: 2, giaBan: 12345 }];
  const packages = [
    { maGoi: 'G01', soLuong: 2 },
    { maGoi: 'G02', soLuong: 1 },
  ];
  assert.deepEqual(buildCreatePayload({ maHV: 'HV01' }, { maCN: 'CN02' }, 0.1234, products, packages), {
    maHV: 'HV01',
    maCN: 'CN02',
    tyLeGiamGia: 0.1234,
    sanPham: [{ maSP: 'SP01', soLuong: 2 }],
    goi: [{ maGoi: 'G01' }, { maGoi: 'G01' }, { maGoi: 'G02' }],
  });
});

test('Tổng sau giảm giá làm tròn đến hai chữ số thập phân', () => {
  assert.equal(roundVnd2(12345 * (1 - 0.1234)), 10821.63);
});
