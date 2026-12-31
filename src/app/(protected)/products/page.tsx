'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Package,
  Plus,
  Search,
  LayoutGrid,
  List,
  Home,
  ShoppingCart,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import ProductCard from '@/components/products/ProductCard';
import ProductTable from '@/components/products/ProductTable';
import AddProductModal from '@/components/products/AddProductModal';
import RecordPurchaseModal from '@/components/products/RecordPurchaseModal';
import type { PaymentSourceType } from '@/lib/paymentSourceHelpers';
import ViewProductModal from '@/components/products/ViewProductModal';
import PurchaseHistoryModal from '@/components/products/PurchaseHistoryModal';
import PriceHistoryModal from '@/components/products/PriceHistoryModal';
import QuickSaleModal from '@/components/sales/QuickSaleModal';
import type { QuickSaleProductOption } from '@/lib/actions/sales';
import { useAuth } from '@/lib/authContext';
import { ShieldAlert } from 'lucide-react';
import {
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  recordPurchase,
} from '@/lib/actions/products';

function ProductsContent() {
  const { role, isStaff, email } = useAuth();
  const searchParams = useSearchParams();
  const initialStockParam = searchParams.get('stockStatus') || 'all';
  const initialSearchParam = searchParams.get('search') || '';
  const initialCatParam = searchParams.get('categoryId') || 'all';
  const initialVendorParam = searchParams.get('vendorId') || 'all';

  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & View State initialized from URL query parameters
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [search, setSearch] = useState(initialSearchParam);
  const [selectedCategory, setSelectedCategory] = useState(initialCatParam);
  const [selectedSubCategory, setSelectedSubCategory] = useState('all');
  const [selectedTag, setSelectedTag] = useState('all');
  const [selectedVendor, setSelectedVendor] = useState(initialVendorParam);
  const [selectedStock, setSelectedStock] = useState(initialStockParam);

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [purchasingProduct, setPurchasingProduct] = useState<any | null>(null);
  const [isRecordPurchaseOpen, setIsRecordPurchaseOpen] = useState(false);
  const [viewingProduct, setViewingProduct] = useState<any | null>(null);
  const [purchasesModalProduct, setPurchasesModalProduct] = useState<any | null>(null);
  const [pricesModalProduct, setPricesModalProduct] = useState<any | null>(null);
  const [quickSellProduct, setQuickSellProduct] = useState<QuickSaleProductOption | null>(null);

  const mapToQuickSaleOption = (prod: any): QuickSaleProductOption => ({
    id: prod.id || prod._id,
    name: prod.name,
    sku: prod.sku,
    barcode: prod.barcode ?? null,
    sellingPrice: Number(prod.sellingPrice) || 0,
    currentStock: Number(prod.currentStock ?? 0),
    minStock:
      prod.minStock !== null && prod.minStock !== undefined && !Number.isNaN(Number(prod.minStock))
        ? Number(prod.minStock)
        : 5,
    unit: prod.unit || 'units',
    unitType: prod.unitType || 'piece',
    unitsPerPack: Math.max(1, Number(prod.unitsPerPack) || 1),
    isService: Boolean(prod.isService),
    categoryId: prod.categoryId || prod.category?._id || prod.category?.id,
    categoryName: prod.category?.name ?? null,
    subCategory: prod.subCategory ?? null,
    tags: Array.isArray(prod.tags) ? prod.tags : [],
  });

  useEffect(() => {
    if (initialStockParam !== 'all') setSelectedStock(initialStockParam);
    if (initialSearchParam !== '') setSearch(initialSearchParam);
    if (initialCatParam !== 'all') setSelectedCategory(initialCatParam);
    if (initialVendorParam !== 'all') setSelectedVendor(initialVendorParam);
  }, [initialStockParam, initialSearchParam, initialCatParam, initialVendorParam]);

  const fetchProductData = async () => {
    try {
      setLoading(true);
      const data = await getProducts(
        search,
        selectedCategory,
        selectedStock,
        selectedVendor,
        selectedSubCategory,
        selectedTag
      );
      setProducts(data);
    } catch (err) {
      console.error('Failed to fetch products:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAuxData = async () => {
    try {
      const catRes = await fetch('/api/categories').then((r) => r.json()).catch(() => ({ categories: [] }));
      if (catRes.categories) setCategories(catRes.categories);

      const vRes = await fetch('/api/vendors').then((r) => r.json()).catch(() => ({ vendors: [] }));
      if (vRes.vendors) setVendors(vRes.vendors);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchAuxData();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchProductData();
    }, 200);
    return () => clearTimeout(timer);
  }, [search, selectedCategory, selectedSubCategory, selectedTag, selectedVendor, selectedStock]);

  const availableSubCategories = Array.from(
    new Set(
      products
        .map((p) => (p.subCategory ? String(p.subCategory).trim() : ''))
        .filter(Boolean)
    )
  ).sort();

  const availableTags = Array.from(
    new Set(
      products.flatMap((p) => (Array.isArray(p.tags) ? p.tags.map((t: string) => String(t).trim()).filter(Boolean) : []))
    )
  ).sort();

  const handleSaveProduct = async (formData: any) => {
    if (editingProduct) {
      await updateProduct(editingProduct._id, formData, role);
    } else {
      await createProduct(formData, role);
    }
    await fetchProductData();
  };

  const handleDeleteProduct = async (id: string) => {
    if (confirm('Are you sure you want to delete this stationery item?')) {
      await deleteProduct(id, role);
      await fetchProductData();
    }
  };

  const handleRecordPurchaseSave = async (
    productId: string,
    quantity: number,
    costPrice: number,
    supplier?: string,
    paymentSource: PaymentSourceType = 'DRAWER_CASH'
  ) => {
    await recordPurchase(productId, quantity, costPrice, supplier, role, paymentSource, email);
    await fetchProductData();
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumbs */}
      <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
        <Home className="w-3.5 h-3.5 text-slate-400" />
        <a href="/" className="hover:text-slate-800">
          Dashboard
        </a>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-slate-800 font-semibold">Products</span>
      </div>

      {/* Header & Main Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Products</h1>
          <p className="text-xs text-slate-500 mt-0.5 font-medium">
            {selectedStock === 'low-stock'
              ? 'Showing Low Stock & Restock Alert Items'
              : 'Manage your inventory items'}
          </p>
        </div>

        {isStaff ? (
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800 shadow-2xs">
            <ShieldAlert className="w-4 h-4 text-amber-600" />
            <span>View-Only Mode (Staff Access)</span>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (products.length > 0) setPurchasingProduct(products[0]);
                setIsRecordPurchaseOpen(true);
              }}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs"
            >
              <ShoppingCart className="w-4 h-4 text-[#00aeef]" />
              <span>Record Purchase</span>
            </button>
            <button
              onClick={() => {
                setEditingProduct(null);
                setIsAddModalOpen(true);
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#00aeef] to-[#0284c7] text-white text-xs font-bold shadow-md hover:shadow-lg transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          </div>
        )}
      </div>

      {/* Mobile-Friendly Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        <button
          type="button"
          onClick={() => {
            setSelectedCategory('all');
            setSelectedSubCategory('all');
          }}
          className={`px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            selectedCategory === 'all'
              ? 'bg-slate-900 border-slate-900 text-white shadow-xs'
              : 'bg-white border-slate-200 text-slate-700 hover:border-[#00aeef] hover:text-[#0284c7]'
          }`}
        >
          All Categories
        </button>
        {categories.map((c) => {
          const active = selectedCategory === c._id;
          return (
            <button
              key={c._id}
              type="button"
              onClick={() => {
                setSelectedCategory(c._id);
                setSelectedSubCategory('all');
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                active
                  ? 'bg-[#00aeef] border-[#00aeef] text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-[#00aeef] hover:text-[#0284c7]'
              }`}
            >
              {c.name}
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search products, SKU, sub-category, tag..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#00aeef] bg-slate-50/50"
          />
        </div>

        {/* Category, Sub-Category, Tag, Vendor & Stock Dropdowns */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <select
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value);
              setSelectedSubCategory('all');
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 font-medium focus:outline-none focus:border-[#00aeef]"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>

          {availableSubCategories.length > 0 && (
            <select
              value={selectedSubCategory}
              onChange={(e) => setSelectedSubCategory(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 font-medium focus:outline-none focus:border-[#00aeef]"
            >
              <option value="all">All Sub-Categories</option>
              {availableSubCategories.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          )}

          {availableTags.length > 0 && (
            <select
              value={selectedTag}
              onChange={(e) => setSelectedTag(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 font-medium focus:outline-none focus:border-[#00aeef]"
            >
              <option value="all">All Tags</option>
              {availableTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}

          <select
            value={selectedVendor}
            onChange={(e) => setSelectedVendor(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 font-medium focus:outline-none focus:border-[#00aeef]"
          >
            <option value="all">All Vendors</option>
            {vendors.map((v) => (
              <option key={v._id} value={v._id}>
                {v.name}
              </option>
            ))}
          </select>

          <select
            value={selectedStock}
            onChange={(e) => setSelectedStock(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 syntax-bold focus:outline-none focus:border-[#00aeef] font-bold text-[#00aeef]"
          >
            <option value="all">All Stock</option>
            <option value="services">Services (No Stock)</option>
            <option value="in-stock">In Stock (&gt; 5)</option>
            <option value="low-stock">Low Stock (≤ 5)</option>
            <option value="out-of-stock">Out of Stock (0)</option>
          </select>

          {/* Grid / Table Toggle */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[#00aeef] text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'table'
                  ? 'bg-[#00aeef] text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Table View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center text-slate-400 text-xs">
          <RefreshCw className="w-8 h-8 animate-spin text-[#00aeef] mb-2" />
          Loading products inventory...
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200/80 shadow-xs">
          <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">No products match this filter</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Try selecting &quot;All Stock&quot; or clearing your search filters.
          </p>
          <button
            onClick={() => {
              setSearch('');
              setSelectedStock('all');
              setSelectedCategory('all');
              setSelectedSubCategory('all');
              setSelectedTag('all');
              setSelectedVendor('all');
            }}
            className="mt-4 px-4 py-2 bg-[#00aeef] text-white text-xs font-bold rounded-xl shadow-xs"
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {products.map((p) => (
            <ProductCard
              key={p._id}
              product={p}
              onView={(prod) => setViewingProduct(prod)}
              onEdit={(prod) => {
                setEditingProduct(prod);
                setIsAddModalOpen(true);
              }}
              onDelete={handleDeleteProduct}
              onOpenPurchases={(prod) => setPurchasesModalProduct(prod)}
              onOpenPrices={(prod) => setPricesModalProduct(prod)}
              onQuickSell={(prod) => setQuickSellProduct(mapToQuickSaleOption(prod))}
            />
          ))}
        </div>
      ) : (
        <ProductTable
          products={products}
          onView={(prod) => setViewingProduct(prod)}
          onEdit={(prod) => {
            setEditingProduct(prod);
            setIsAddModalOpen(true);
          }}
          onDelete={handleDeleteProduct}
          onOpenPurchases={(prod) => setPurchasesModalProduct(prod)}
          onOpenPrices={(prod) => setPricesModalProduct(prod)}
        />
      )}

      {/* Modals */}
      <ViewProductModal
        isOpen={!!viewingProduct}
        onClose={() => setViewingProduct(null)}
        product={viewingProduct}
      />

      <PurchaseHistoryModal
        isOpen={!!purchasesModalProduct}
        onClose={() => setPurchasesModalProduct(null)}
        product={purchasesModalProduct}
      />

      <PriceHistoryModal
        isOpen={!!pricesModalProduct}
        onClose={() => setPricesModalProduct(null)}
        product={pricesModalProduct}
      />

      <AddProductModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        categories={categories}
        vendors={vendors}
        initialData={editingProduct}
        onSave={handleSaveProduct}
      />

      <RecordPurchaseModal
        isOpen={isRecordPurchaseOpen || !!purchasingProduct}
        onClose={() => {
          setIsRecordPurchaseOpen(false);
          setPurchasingProduct(null);
        }}
        product={purchasingProduct}
        products={products}
        onSave={handleRecordPurchaseSave}
      />

      <QuickSaleModal
        isOpen={Boolean(quickSellProduct)}
        onClose={() => setQuickSellProduct(null)}
        initialProduct={quickSellProduct}
        products={products.map(mapToQuickSaleOption)}
        onSaleSaved={async () => {
          await fetchProductData();
        }}
      />
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={
      <div className="py-20 flex flex-col items-center justify-center text-slate-400 text-xs">
        <RefreshCw className="w-8 h-8 animate-spin text-[#00aeef] mb-2" />
        Loading...
      </div>
    }>
      <ProductsContent />
    </Suspense>
  );
}
