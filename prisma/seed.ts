import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

interface SeedItem {
  name: string;
  subCategory: string;
  sku: string;
  sellingPrice: number;
  costPrice: number;
  unit?: string;
  unitType?: string;
  unitsPerPack?: number;
  tags?: string[];
  currentStock?: number;
  minStock?: number;
  isService?: boolean;
  isCustomPrinting?: boolean;
}

interface SeedCategory {
  name: string;
  slug: string;
  description: string;
  isService: boolean;
  items: SeedItem[];
}

const CATALOG: SeedCategory[] = [
  {
    name: 'School Stationery & Writing',
    slug: 'school-stationery-writing',
    description: 'Pens, pencils, correction tools, geometry & math instruments, colors and markers.',
    isService: false,
    items: [
      // Pens & Pencils
      { name: 'Ball Pen (₹5)', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-001', sellingPrice: 5, costPrice: 3.5, unit: 'pcs', unitType: 'piece', unitsPerPack: 20, tags: ['₹5 MRP', 'Pen'] },
      { name: 'Ball Pen (₹10)', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-002', sellingPrice: 10, costPrice: 7, unit: 'pcs', unitType: 'piece', unitsPerPack: 20, tags: ['₹10 MRP', 'Pen'] },
      { name: 'Ball Pen (₹20)', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-003', sellingPrice: 20, costPrice: 14, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['₹20 MRP', 'Pen'] },
      { name: 'Gel Pen', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-004', sellingPrice: 10, costPrice: 7, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['₹10 MRP', 'Gel Pen'] },
      { name: 'Fountain / Ink Pen', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-005', sellingPrice: 45, costPrice: 30, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Ink Pen'] },
      { name: 'Wooden Pencil (HB)', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-006', sellingPrice: 5, costPrice: 3.2, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Apsara', 'Doms', '₹5 MRP'] },
      { name: 'Wooden Pencil (2B)', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-007', sellingPrice: 7, costPrice: 4.5, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Apsara', 'Drawing'] },
      { name: 'Mechanical Pencil (0.5mm)', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-008', sellingPrice: 20, costPrice: 13, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['0.5mm'] },
      { name: 'Mechanical Pencil (0.7mm)', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-009', sellingPrice: 20, costPrice: 13, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['0.7mm'] },
      { name: 'Pencil Leads', subCategory: 'Pens & Pencils', sku: 'SEED-SSW-010', sellingPrice: 15, costPrice: 9, unit: 'tubes', unitType: 'packet', unitsPerPack: 10, tags: ['Leads'] },
      // Correction & Sharpening
      { name: 'Eraser', subCategory: 'Correction & Sharpening', sku: 'SEED-SSW-011', sellingPrice: 5, costPrice: 3, unit: 'pcs', unitType: 'piece', unitsPerPack: 20, tags: ['Apsara', 'Doms', '₹5 MRP'] },
      { name: 'Sharpener', subCategory: 'Correction & Sharpening', sku: 'SEED-SSW-012', sellingPrice: 5, costPrice: 3, unit: 'pcs', unitType: 'piece', unitsPerPack: 20, tags: ['Apsara', 'Doms', '₹5 MRP'] },
      { name: 'Correction Pen / Whitener', subCategory: 'Correction & Sharpening', sku: 'SEED-SSW-013', sellingPrice: 25, costPrice: 17, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Whitener'] },
      { name: 'Correction Tape', subCategory: 'Correction & Sharpening', sku: 'SEED-SSW-014', sellingPrice: 40, costPrice: 28, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Correction'] },
      // Geometry & Math
      { name: 'Geometry Box', subCategory: 'Geometry & Math', sku: 'SEED-SSW-015', sellingPrice: 120, costPrice: 85, unit: 'boxes', unitType: 'box', unitsPerPack: 1, tags: ['Classmate', 'Doms'] },
      { name: 'Plastic Scale (15cm)', subCategory: 'Geometry & Math', sku: 'SEED-SSW-016', sellingPrice: 10, costPrice: 6, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['₹10 MRP'] },
      { name: 'Plastic Scale (30cm)', subCategory: 'Geometry & Math', sku: 'SEED-SSW-017', sellingPrice: 15, costPrice: 10, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Scale'] },
      { name: 'Steel Scale (15cm)', subCategory: 'Geometry & Math', sku: 'SEED-SSW-018', sellingPrice: 20, costPrice: 13, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Steel'] },
      { name: 'Steel Scale (30cm)', subCategory: 'Geometry & Math', sku: 'SEED-SSW-019', sellingPrice: 35, costPrice: 24, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Steel'] },
      { name: 'Protractor', subCategory: 'Geometry & Math', sku: 'SEED-SSW-020', sellingPrice: 10, costPrice: 6, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Geometry'] },
      { name: 'Compass', subCategory: 'Geometry & Math', sku: 'SEED-SSW-021', sellingPrice: 30, costPrice: 20, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Geometry'] },
      { name: 'Divider', subCategory: 'Geometry & Math', sku: 'SEED-SSW-022', sellingPrice: 25, costPrice: 16, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Geometry'] },
      // Colors & Markers
      { name: 'Wax Crayons', subCategory: 'Colors & Markers', sku: 'SEED-SSW-023', sellingPrice: 20, costPrice: 13, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Doms', 'Colors'] },
      { name: 'Oil Pastels', subCategory: 'Colors & Markers', sku: 'SEED-SSW-024', sellingPrice: 50, costPrice: 35, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Doms', 'Pastels'] },
      { name: 'Pencil Colors', subCategory: 'Colors & Markers', sku: 'SEED-SSW-025', sellingPrice: 60, costPrice: 42, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Doms', 'Apsara'] },
      { name: 'Sketch Pens', subCategory: 'Colors & Markers', sku: 'SEED-SSW-026', sellingPrice: 30, costPrice: 20, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Doms', 'Colors'] },
      { name: 'Permanent Marker', subCategory: 'Colors & Markers', sku: 'SEED-SSW-027', sellingPrice: 20, costPrice: 13, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Marker'] },
      { name: 'Whiteboard Marker', subCategory: 'Colors & Markers', sku: 'SEED-SSW-028', sellingPrice: 25, costPrice: 17, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Marker'] },
      { name: 'Highlighter', subCategory: 'Colors & Markers', sku: 'SEED-SSW-029', sellingPrice: 25, costPrice: 17, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Highlighter'] },
    ],
  },
  {
    name: 'Notebooks, Registers & Paper',
    slug: 'notebooks-registers-paper',
    description: 'School notebooks, long registers, practical files, A4 copier sheets and chart papers.',
    isService: false,
    items: [
      // Notebooks
      { name: 'Single-Line Notebook', subCategory: 'Notebooks', sku: 'SEED-NRP-001', sellingPrice: 50, costPrice: 36, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Classmate', 'Notebook'] },
      { name: 'Four-Line Notebook', subCategory: 'Notebooks', sku: 'SEED-NRP-002', sellingPrice: 45, costPrice: 32, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Classmate', 'Notebook'] },
      { name: 'Square / Math Notebook', subCategory: 'Notebooks', sku: 'SEED-NRP-003', sellingPrice: 45, costPrice: 32, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Math', 'Notebook'] },
      { name: 'Interleaf Notebook', subCategory: 'Notebooks', sku: 'SEED-NRP-004', sellingPrice: 55, costPrice: 40, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Science', 'Notebook'] },
      { name: 'Drawing Book (A4)', subCategory: 'Notebooks', sku: 'SEED-NRP-005', sellingPrice: 40, costPrice: 28, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['A4', 'Drawing'] },
      { name: 'Drawing Book (A3)', subCategory: 'Notebooks', sku: 'SEED-NRP-006', sellingPrice: 70, costPrice: 50, unit: 'pcs', unitType: 'piece', unitsPerPack: 6, tags: ['A3', 'Drawing'] },
      { name: 'Spiral Notebook', subCategory: 'Notebooks', sku: 'SEED-NRP-007', sellingPrice: 80, costPrice: 58, unit: 'pcs', unitType: 'piece', unitsPerPack: 6, tags: ['Classmate', 'Spiral'] },
      { name: 'Pocket Diary', subCategory: 'Notebooks', sku: 'SEED-NRP-008', sellingPrice: 30, costPrice: 20, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Diary'] },
      // Registers & Ruled Sheets
      { name: 'Long Register (100 Pages)', subCategory: 'Registers & Ruled Sheets', sku: 'SEED-NRP-009', sellingPrice: 55, costPrice: 40, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Register'] },
      { name: 'Long Register (200 Pages)', subCategory: 'Registers & Ruled Sheets', sku: 'SEED-NRP-010', sellingPrice: 90, costPrice: 66, unit: 'pcs', unitType: 'piece', unitsPerPack: 6, tags: ['Register'] },
      { name: 'Long Register (400 Pages)', subCategory: 'Registers & Ruled Sheets', sku: 'SEED-NRP-011', sellingPrice: 160, costPrice: 120, unit: 'pcs', unitType: 'piece', unitsPerPack: 4, tags: ['Register'] },
      { name: 'Practical File / Record', subCategory: 'Registers & Ruled Sheets', sku: 'SEED-NRP-012', sellingPrice: 65, costPrice: 45, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Practical'] },
      { name: 'A4 Ruled Sheets (Loose)', subCategory: 'Registers & Ruled Sheets', sku: 'SEED-NRP-013', sellingPrice: 2, costPrice: 1, unit: 'sheets', unitType: 'sheet', unitsPerPack: 100, tags: ['Loose', 'A4'] },
      { name: 'A4 Ruled Sheets (Packet)', subCategory: 'Registers & Ruled Sheets', sku: 'SEED-NRP-014', sellingPrice: 45, costPrice: 30, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['A4', 'Ruled'] },
      { name: 'Graph Paper', subCategory: 'Registers & Ruled Sheets', sku: 'SEED-NRP-015', sellingPrice: 3, costPrice: 1.5, unit: 'sheets', unitType: 'sheet', unitsPerPack: 100, tags: ['Graph', 'Math'] },
      { name: 'Assignment Sheets', subCategory: 'Registers & Ruled Sheets', sku: 'SEED-NRP-016', sellingPrice: 35, costPrice: 22, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Assignment'] },
      // Loose Paper & Packs
      { name: 'A4 Copier Paper (Loose Sheet)', subCategory: 'Loose Paper & Packs', sku: 'SEED-NRP-017', sellingPrice: 2, costPrice: 0.7, unit: 'sheets', unitType: 'sheet', unitsPerPack: 500, tags: ['A4', 'Loose', '75 GSM'] },
      { name: 'A4 Copier Paper Ream (70/75/80 GSM)', subCategory: 'Loose Paper & Packs', sku: 'SEED-NRP-018', sellingPrice: 290, costPrice: 235, unit: 'reams', unitType: 'packet', unitsPerPack: 500, tags: ['A4', 'Ream', '75 GSM'] },
      { name: 'Colored A4 Sheets', subCategory: 'Loose Paper & Packs', sku: 'SEED-NRP-019', sellingPrice: 5, costPrice: 2.5, unit: 'sheets', unitType: 'sheet', unitsPerPack: 100, tags: ['A4', 'Colored'] },
      { name: 'Pastel Sheets', subCategory: 'Loose Paper & Packs', sku: 'SEED-NRP-020', sellingPrice: 10, costPrice: 6, unit: 'sheets', unitType: 'sheet', unitsPerPack: 50, tags: ['Pastel', 'Craft'] },
      { name: 'Chart Paper (White)', subCategory: 'Loose Paper & Packs', sku: 'SEED-NRP-021', sellingPrice: 10, costPrice: 6, unit: 'sheets', unitType: 'sheet', unitsPerPack: 50, tags: ['Chart', '₹10 MRP'] },
      { name: 'Chart Paper (Colored)', subCategory: 'Loose Paper & Packs', sku: 'SEED-NRP-022', sellingPrice: 15, costPrice: 9, unit: 'sheets', unitType: 'sheet', unitsPerPack: 50, tags: ['Chart', 'Colored'] },
      { name: 'Tracing Paper', subCategory: 'Loose Paper & Packs', sku: 'SEED-NRP-023', sellingPrice: 5, costPrice: 2.5, unit: 'sheets', unitType: 'sheet', unitsPerPack: 50, tags: ['Tracing'] },
      { name: 'Carbon Paper', subCategory: 'Loose Paper & Packs', sku: 'SEED-NRP-024', sellingPrice: 5, costPrice: 2.5, unit: 'sheets', unitType: 'sheet', unitsPerPack: 100, tags: ['Carbon'] },
    ],
  },
  {
    name: 'Art, Craft & School Projects',
    slug: 'art-craft-school-projects',
    description: 'Adhesives, cutting tools, craft supplies, paints, brushes and modeling clay.',
    isService: false,
    items: [
      // Adhesives & Cutting
      { name: 'Glue Stick', subCategory: 'Adhesives & Cutting', sku: 'SEED-ACP-001', sellingPrice: 25, costPrice: 16, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Adhesive'] },
      { name: 'Fevicol Tube / Bottle', subCategory: 'Adhesives & Cutting', sku: 'SEED-ACP-002', sellingPrice: 20, costPrice: 14, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Fevicol'] },
      { name: 'Fevikwik', subCategory: 'Adhesives & Cutting', sku: 'SEED-ACP-003', sellingPrice: 5, costPrice: 3.5, unit: 'pcs', unitType: 'piece', unitsPerPack: 20, tags: ['₹5 MRP', 'Fevikwik'] },
      { name: 'Cello Tape', subCategory: 'Adhesives & Cutting', sku: 'SEED-ACP-004', sellingPrice: 20, costPrice: 12, unit: 'rolls', unitType: 'piece', unitsPerPack: 6, tags: ['Tape'] },
      { name: 'Double-Sided Tape', subCategory: 'Adhesives & Cutting', sku: 'SEED-ACP-005', sellingPrice: 30, costPrice: 18, unit: 'rolls', unitType: 'piece', unitsPerPack: 6, tags: ['Tape'] },
      { name: 'Paper Tape', subCategory: 'Adhesives & Cutting', sku: 'SEED-ACP-006', sellingPrice: 35, costPrice: 22, unit: 'rolls', unitType: 'piece', unitsPerPack: 6, tags: ['Masking'] },
      { name: 'Craft Scissors', subCategory: 'Adhesives & Cutting', sku: 'SEED-ACP-007', sellingPrice: 45, costPrice: 30, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Scissors'] },
      { name: 'Paper Cutter', subCategory: 'Adhesives & Cutting', sku: 'SEED-ACP-008', sellingPrice: 25, costPrice: 15, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Cutter'] },
      // Craft Materials
      { name: 'Origami Paper', subCategory: 'Craft Materials', sku: 'SEED-ACP-009', sellingPrice: 30, costPrice: 18, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Craft'] },
      { name: 'Glitter Sheet (Foam)', subCategory: 'Craft Materials', sku: 'SEED-ACP-010', sellingPrice: 25, costPrice: 14, unit: 'sheets', unitType: 'sheet', unitsPerPack: 10, tags: ['Glitter', 'Foam'] },
      { name: 'Glitter Sheet (Paper)', subCategory: 'Craft Materials', sku: 'SEED-ACP-011', sellingPrice: 15, costPrice: 9, unit: 'sheets', unitType: 'sheet', unitsPerPack: 10, tags: ['Glitter'] },
      { name: 'Ice-Cream Sticks', subCategory: 'Craft Materials', sku: 'SEED-ACP-012', sellingPrice: 20, costPrice: 11, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Craft'] },
      { name: 'Googly Eyes', subCategory: 'Craft Materials', sku: 'SEED-ACP-013', sellingPrice: 20, costPrice: 10, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Craft'] },
      { name: 'Pom-Poms', subCategory: 'Craft Materials', sku: 'SEED-ACP-014', sellingPrice: 25, costPrice: 14, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Craft'] },
      { name: 'Satin Ribbon', subCategory: 'Craft Materials', sku: 'SEED-ACP-015', sellingPrice: 20, costPrice: 12, unit: 'rolls', unitType: 'piece', unitsPerPack: 1, tags: ['Ribbon'] },
      { name: 'Thermocol Sheet', subCategory: 'Craft Materials', sku: 'SEED-ACP-016', sellingPrice: 30, costPrice: 18, unit: 'sheets', unitType: 'sheet', unitsPerPack: 10, tags: ['Project'] },
      { name: 'Thermocol Balls', subCategory: 'Craft Materials', sku: 'SEED-ACP-017', sellingPrice: 20, costPrice: 11, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Project'] },
      // Paints & Brushes
      { name: 'Watercolors (Cakes)', subCategory: 'Paints & Brushes', sku: 'SEED-ACP-018', sellingPrice: 40, costPrice: 28, unit: 'sets', unitType: 'box', unitsPerPack: 1, tags: ['Doms', 'Paints'] },
      { name: 'Watercolors (Tubes)', subCategory: 'Paints & Brushes', sku: 'SEED-ACP-019', sellingPrice: 90, costPrice: 65, unit: 'sets', unitType: 'box', unitsPerPack: 1, tags: ['Doms', 'Paints'] },
      { name: 'Poster Colors', subCategory: 'Paints & Brushes', sku: 'SEED-ACP-020', sellingPrice: 110, costPrice: 80, unit: 'sets', unitType: 'box', unitsPerPack: 1, tags: ['Doms', 'Paints'] },
      { name: 'Acrylic Colors', subCategory: 'Paints & Brushes', sku: 'SEED-ACP-021', sellingPrice: 150, costPrice: 105, unit: 'sets', unitType: 'box', unitsPerPack: 1, tags: ['Acrylic'] },
      { name: 'Paintbrush Set (Round/Flat)', subCategory: 'Paints & Brushes', sku: 'SEED-ACP-022', sellingPrice: 60, costPrice: 40, unit: 'sets', unitType: 'packet', unitsPerPack: 1, tags: ['Brushes'] },
      { name: 'Color Palette', subCategory: 'Paints & Brushes', sku: 'SEED-ACP-023', sellingPrice: 25, costPrice: 15, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Painting'] },
      // Modeling
      { name: 'Clay & Dough Set', subCategory: 'Modeling', sku: 'SEED-ACP-024', sellingPrice: 50, costPrice: 32, unit: 'sets', unitType: 'packet', unitsPerPack: 1, tags: ['Doms', 'Clay'] },
      { name: 'Mouldit', subCategory: 'Modeling', sku: 'SEED-ACP-025', sellingPrice: 25, costPrice: 17, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Fevicryl', 'Clay'] },
    ],
  },
  {
    name: 'Books & Educational Material',
    slug: 'books-educational-material',
    description: 'NCERT textbooks, reference guides, sample papers and kids learning books.',
    isService: false,
    items: [
      // School & Reference
      { name: 'NCERT Textbook', subCategory: 'School & Reference', sku: 'SEED-BEM-001', sellingPrice: 100, costPrice: 80, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['NCERT', 'Textbook'] },
      { name: 'Guide / Refresher', subCategory: 'School & Reference', sku: 'SEED-BEM-002', sellingPrice: 250, costPrice: 195, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Guide'] },
      { name: 'Sample Paper', subCategory: 'School & Reference', sku: 'SEED-BEM-003', sellingPrice: 180, costPrice: 140, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Exam'] },
      { name: 'Grammar & Translation Book', subCategory: 'School & Reference', sku: 'SEED-BEM-004', sellingPrice: 140, costPrice: 105, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Grammar'] },
      { name: 'Atlas', subCategory: 'School & Reference', sku: 'SEED-BEM-005', sellingPrice: 150, costPrice: 115, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Map'] },
      { name: 'Dictionary', subCategory: 'School & Reference', sku: 'SEED-BEM-006', sellingPrice: 180, costPrice: 135, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Reference'] },
      // Kids Learning
      { name: 'Alphabet / Number Book', subCategory: 'Kids Learning', sku: 'SEED-BEM-007', sellingPrice: 40, costPrice: 26, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Kids'] },
      { name: 'Cursive Writing Book', subCategory: 'Kids Learning', sku: 'SEED-BEM-008', sellingPrice: 45, costPrice: 30, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Kids'] },
      { name: 'Coloring Book', subCategory: 'Kids Learning', sku: 'SEED-BEM-009', sellingPrice: 35, costPrice: 22, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Kids', 'Coloring'] },
      { name: 'Sticker Book', subCategory: 'Kids Learning', sku: 'SEED-BEM-010', sellingPrice: 50, costPrice: 32, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Kids'] },
      { name: 'Moral Storybook', subCategory: 'Kids Learning', sku: 'SEED-BEM-011', sellingPrice: 60, costPrice: 40, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['Story'] },
      { name: 'GK Book', subCategory: 'Kids Learning', sku: 'SEED-BEM-012', sellingPrice: 90, costPrice: 65, unit: 'books', unitType: 'piece', unitsPerPack: 1, tags: ['GK'] },
    ],
  },
  {
    name: 'Toys & Gifts',
    slug: 'toys-gifts',
    description: 'Brain games, return-gift toys, sports items and gift wrapping accessories.',
    isService: false,
    items: [
      // Educational & Brain Games
      { name: "Rubik's Cube", subCategory: 'Educational & Brain Games', sku: 'SEED-TNG-001', sellingPrice: 120, costPrice: 75, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Cube', 'Puzzle'] },
      { name: 'Puzzle Set', subCategory: 'Educational & Brain Games', sku: 'SEED-TNG-002', sellingPrice: 150, costPrice: 95, unit: 'sets', unitType: 'box', unitsPerPack: 1, tags: ['Puzzle'] },
      { name: 'Building Blocks', subCategory: 'Educational & Brain Games', sku: 'SEED-TNG-003', sellingPrice: 180, costPrice: 115, unit: 'sets', unitType: 'box', unitsPerPack: 1, tags: ['Kids'] },
      { name: 'Abacus', subCategory: 'Educational & Brain Games', sku: 'SEED-TNG-004', sellingPrice: 140, costPrice: 90, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Math'] },
      { name: 'Chess Board', subCategory: 'Educational & Brain Games', sku: 'SEED-TNG-005', sellingPrice: 200, costPrice: 135, unit: 'sets', unitType: 'box', unitsPerPack: 1, tags: ['Board Game'] },
      { name: 'Ludo Board', subCategory: 'Educational & Brain Games', sku: 'SEED-TNG-006', sellingPrice: 120, costPrice: 80, unit: 'sets', unitType: 'box', unitsPerPack: 1, tags: ['Board Game'] },
      { name: 'Carrom Coins & Striker', subCategory: 'Educational & Brain Games', sku: 'SEED-TNG-007', sellingPrice: 160, costPrice: 105, unit: 'sets', unitType: 'packet', unitsPerPack: 1, tags: ['Carrom'] },
      // Small & Return-Gift Toys
      { name: 'Die-Cast / Toy Car', subCategory: 'Small & Return-Gift Toys', sku: 'SEED-TNG-008', sellingPrice: 60, costPrice: 36, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Return Gift'] },
      { name: 'Action Figure', subCategory: 'Small & Return-Gift Toys', sku: 'SEED-TNG-009', sellingPrice: 100, costPrice: 65, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Toy'] },
      { name: 'Doll', subCategory: 'Small & Return-Gift Toys', sku: 'SEED-TNG-010', sellingPrice: 120, costPrice: 75, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Toy'] },
      { name: 'Yo-Yo', subCategory: 'Small & Return-Gift Toys', sku: 'SEED-TNG-011', sellingPrice: 30, costPrice: 18, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Return Gift'] },
      { name: 'Slime', subCategory: 'Small & Return-Gift Toys', sku: 'SEED-TNG-012', sellingPrice: 40, costPrice: 24, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Return Gift'] },
      { name: 'Bubbles', subCategory: 'Small & Return-Gift Toys', sku: 'SEED-TNG-013', sellingPrice: 20, costPrice: 12, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Return Gift'] },
      { name: 'Skipping Rope', subCategory: 'Small & Return-Gift Toys', sku: 'SEED-TNG-014', sellingPrice: 60, costPrice: 38, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Sports'] },
      { name: 'Cricket Tennis Ball', subCategory: 'Small & Return-Gift Toys', sku: 'SEED-TNG-015', sellingPrice: 45, costPrice: 28, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Sports'] },
      { name: 'Badminton Shuttlecock', subCategory: 'Small & Return-Gift Toys', sku: 'SEED-TNG-016', sellingPrice: 35, costPrice: 22, unit: 'pcs', unitType: 'piece', unitsPerPack: 6, tags: ['Sports'] },
      // Gift Wrapping
      { name: 'Gift Wrap Sheet', subCategory: 'Gift Wrapping', sku: 'SEED-TNG-017', sellingPrice: 15, costPrice: 8, unit: 'sheets', unitType: 'sheet', unitsPerPack: 25, tags: ['Gift'] },
      { name: 'Gift Bag', subCategory: 'Gift Wrapping', sku: 'SEED-TNG-018', sellingPrice: 30, costPrice: 18, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['Gift'] },
      { name: 'Birthday Banner', subCategory: 'Gift Wrapping', sku: 'SEED-TNG-019', sellingPrice: 60, costPrice: 35, unit: 'pcs', unitType: 'packet', unitsPerPack: 1, tags: ['Birthday'] },
      { name: 'Balloons Packet', subCategory: 'Gift Wrapping', sku: 'SEED-TNG-020', sellingPrice: 40, costPrice: 22, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Birthday'] },
      { name: 'Birthday Candles', subCategory: 'Gift Wrapping', sku: 'SEED-TNG-021', sellingPrice: 20, costPrice: 11, unit: 'packets', unitType: 'packet', unitsPerPack: 1, tags: ['Birthday'] },
      { name: 'Greeting Card', subCategory: 'Gift Wrapping', sku: 'SEED-TNG-022', sellingPrice: 30, costPrice: 16, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Gift'] },
    ],
  },
  {
    name: 'Office & Filing Supplies',
    slug: 'office-filing-supplies',
    description: 'Files, folders, binders, staplers, clips, sticky notes and calculators.',
    isService: false,
    items: [
      // Files & Folders
      { name: 'Cobra File', subCategory: 'Files & Folders', sku: 'SEED-OFS-001', sellingPrice: 25, costPrice: 15, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['File'] },
      { name: 'Button Folder', subCategory: 'Files & Folders', sku: 'SEED-OFS-002', sellingPrice: 20, costPrice: 11, unit: 'pcs', unitType: 'piece', unitsPerPack: 10, tags: ['Folder'] },
      { name: 'Document / L-Folder', subCategory: 'Files & Folders', sku: 'SEED-OFS-003', sellingPrice: 10, costPrice: 5.5, unit: 'pcs', unitType: 'piece', unitsPerPack: 12, tags: ['₹10 MRP', 'Folder'] },
      { name: 'Ring Binder', subCategory: 'Files & Folders', sku: 'SEED-OFS-004', sellingPrice: 120, costPrice: 80, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Binder'] },
      { name: 'Clipboard / Exam Pad', subCategory: 'Files & Folders', sku: 'SEED-OFS-005', sellingPrice: 60, costPrice: 38, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Exam'] },
      { name: 'Expanding Document Bag', subCategory: 'Files & Folders', sku: 'SEED-OFS-006', sellingPrice: 140, costPrice: 95, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Bag'] },
      // Desk Accessories
      { name: 'Stapler', subCategory: 'Desk Accessories', sku: 'SEED-OFS-007', sellingPrice: 65, costPrice: 42, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Kangaro'] },
      { name: 'Staple Pins (No. 10)', subCategory: 'Desk Accessories', sku: 'SEED-OFS-008', sellingPrice: 12, costPrice: 7.5, unit: 'boxes', unitType: 'box', unitsPerPack: 20, tags: ['Kangaro'] },
      { name: 'Staple Pins (24/6)', subCategory: 'Desk Accessories', sku: 'SEED-OFS-009', sellingPrice: 22, costPrice: 14, unit: 'boxes', unitType: 'box', unitsPerPack: 10, tags: ['Kangaro'] },
      { name: 'Paper Punch', subCategory: 'Desk Accessories', sku: 'SEED-OFS-010', sellingPrice: 110, costPrice: 75, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Kangaro'] },
      { name: 'Binder Clips', subCategory: 'Desk Accessories', sku: 'SEED-OFS-011', sellingPrice: 30, costPrice: 18, unit: 'boxes', unitType: 'box', unitsPerPack: 1, tags: ['Clips'] },
      { name: 'Paper Clips', subCategory: 'Desk Accessories', sku: 'SEED-OFS-012', sellingPrice: 20, costPrice: 12, unit: 'boxes', unitType: 'box', unitsPerPack: 1, tags: ['Clips'] },
      { name: 'Sticky Notes', subCategory: 'Desk Accessories', sku: 'SEED-OFS-013', sellingPrice: 35, costPrice: 22, unit: 'pads', unitType: 'packet', unitsPerPack: 1, tags: ['Notes'] },
      { name: 'Stamp Pad & Ink', subCategory: 'Desk Accessories', sku: 'SEED-OFS-014', sellingPrice: 45, costPrice: 28, unit: 'sets', unitType: 'piece', unitsPerPack: 1, tags: ['Office'] },
      { name: 'Calculator', subCategory: 'Desk Accessories', sku: 'SEED-OFS-015', sellingPrice: 220, costPrice: 155, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Calculator'] },
    ],
  },
  {
    name: 'Printing, Photocopy & Digital Services',
    slug: 'printing-photocopy-digital-services',
    description: 'Zero-stock digital, print, photocopy, lamination, binding and citizen services.',
    isService: true,
    items: [
      // Print & Copy
      { name: 'B&W Printout (A4)', subCategory: 'Print & Copy', sku: 'SEED-SRV-001', sellingPrice: 5, costPrice: 0, unit: 'pages', unitType: 'sheet', unitsPerPack: 1, isService: true, isCustomPrinting: true, tags: ['Service', 'Print'] },
      { name: 'Color Printout (A4)', subCategory: 'Print & Copy', sku: 'SEED-SRV-002', sellingPrice: 15, costPrice: 0, unit: 'pages', unitType: 'sheet', unitsPerPack: 1, isService: true, isCustomPrinting: true, tags: ['Service', 'Color'] },
      { name: 'Photocopy (Single Side)', subCategory: 'Print & Copy', sku: 'SEED-SRV-003', sellingPrice: 2, costPrice: 0, unit: 'pages', unitType: 'sheet', unitsPerPack: 1, isService: true, isCustomPrinting: true, tags: ['Service', 'Xerox'] },
      { name: 'Photocopy (Double Side)', subCategory: 'Print & Copy', sku: 'SEED-SRV-004', sellingPrice: 3, costPrice: 0, unit: 'pages', unitType: 'sheet', unitsPerPack: 1, isService: true, isCustomPrinting: true, tags: ['Service', 'Xerox'] },
      { name: 'Document Scanning', subCategory: 'Print & Copy', sku: 'SEED-SRV-005', sellingPrice: 10, costPrice: 0, unit: 'pages', unitType: 'piece', unitsPerPack: 1, isService: true, isCustomPrinting: true, tags: ['Service', 'Scan'] },
      // Finishing & IDs
      { name: 'Lamination (A4)', subCategory: 'Finishing & IDs', sku: 'SEED-SRV-006', sellingPrice: 30, costPrice: 0, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, isService: true, isCustomPrinting: true, tags: ['Service', 'Lamination'] },
      { name: 'Lamination (ID Card / Aadhaar)', subCategory: 'Finishing & IDs', sku: 'SEED-SRV-007', sellingPrice: 20, costPrice: 0, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, isService: true, isCustomPrinting: true, tags: ['Service', 'ID'] },
      { name: 'Spiral Binding', subCategory: 'Finishing & IDs', sku: 'SEED-SRV-008', sellingPrice: 50, costPrice: 0, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, isService: true, isCustomPrinting: true, tags: ['Service', 'Binding'] },
      { name: 'Passport-Size Photos (Instant Print)', subCategory: 'Finishing & IDs', sku: 'SEED-SRV-009', sellingPrice: 50, costPrice: 0, unit: 'sets', unitType: 'packet', unitsPerPack: 1, isService: true, isCustomPrinting: true, tags: ['Service', 'Photo'] },
      // Online / Citizen Services
      { name: 'Online Form Filling', subCategory: 'Online / Citizen Services', sku: 'SEED-SRV-010', sellingPrice: 50, costPrice: 0, unit: 'forms', unitType: 'piece', unitsPerPack: 1, isService: true, tags: ['Service', 'Online'] },
      { name: 'PAN / Aadhaar Update Service', subCategory: 'Online / Citizen Services', sku: 'SEED-SRV-011', sellingPrice: 100, costPrice: 0, unit: 'requests', unitType: 'piece', unitsPerPack: 1, isService: true, tags: ['Service', 'CSC'] },
      { name: 'Ticket Booking', subCategory: 'Online / Citizen Services', sku: 'SEED-SRV-012', sellingPrice: 50, costPrice: 0, unit: 'tickets', unitType: 'piece', unitsPerPack: 1, isService: true, tags: ['Service', 'Booking'] },
      { name: 'Bill Payment', subCategory: 'Online / Citizen Services', sku: 'SEED-SRV-013', sellingPrice: 20, costPrice: 0, unit: 'bills', unitType: 'piece', unitsPerPack: 1, isService: true, tags: ['Service', 'Online'] },
    ],
  },
  {
    name: 'School Essentials & Miscellaneous',
    slug: 'school-essentials-miscellaneous',
    description: 'Daily carry pouches, bottles, lunch boxes, ID holders and book covering rolls.',
    isService: false,
    items: [
      // Daily Carry
      { name: 'Pencil Pouch', subCategory: 'Daily Carry', sku: 'SEED-SEM-001', sellingPrice: 60, costPrice: 38, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Pouch'] },
      { name: 'Compass Pouch', subCategory: 'Daily Carry', sku: 'SEED-SEM-002', sellingPrice: 80, costPrice: 52, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Pouch'] },
      { name: 'Exam Board', subCategory: 'Daily Carry', sku: 'SEED-SEM-003', sellingPrice: 70, costPrice: 45, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Exam'] },
      { name: 'Water Bottle', subCategory: 'Daily Carry', sku: 'SEED-SEM-004', sellingPrice: 150, costPrice: 100, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Bottle'] },
      { name: 'Lunch Box', subCategory: 'Daily Carry', sku: 'SEED-SEM-005', sellingPrice: 180, costPrice: 120, unit: 'pcs', unitType: 'piece', unitsPerPack: 1, tags: ['Tiffin'] },
      { name: 'ID Card Holder & Lanyard', subCategory: 'Daily Carry', sku: 'SEED-SEM-006', sellingPrice: 25, costPrice: 14, unit: 'sets', unitType: 'piece', unitsPerPack: 1, tags: ['ID'] },
      // Book Care
      { name: 'Brown Paper Roll', subCategory: 'Book Care', sku: 'SEED-SEM-007', sellingPrice: 30, costPrice: 18, unit: 'rolls', unitType: 'piece', unitsPerPack: 1, tags: ['Cover'] },
      { name: 'Transparent Plastic Cover Roll', subCategory: 'Book Care', sku: 'SEED-SEM-008', sellingPrice: 40, costPrice: 25, unit: 'rolls', unitType: 'piece', unitsPerPack: 1, tags: ['Cover'] },
      { name: 'Name Stickers / Labels', subCategory: 'Book Care', sku: 'SEED-SEM-009', sellingPrice: 20, costPrice: 11, unit: 'sheets', unitType: 'packet', unitsPerPack: 1, tags: ['Labels'] },
    ],
  },
];

async function main() {
  const isDemo = false;

  const beforeCategories = await prisma.category.count({ where: { isDemo } });
  const beforeProducts = await prisma.product.count({ where: { isDemo } });
  console.log(`Before seed (isDemo=${isDemo}): ${beforeCategories} categories, ${beforeProducts} products`);

  let categoriesUpserted = 0;
  let productsCreated = 0;
  let productsSkippedExisting = 0;

  for (const cat of CATALOG) {
    const savedCategory = await prisma.category.upsert({
      where: { name_isDemo: { name: cat.name, isDemo } },
      update: {
        description: cat.description,
      },
      create: {
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        productCount: 0,
        isDemo,
      },
    });
    categoriesUpserted++;

    for (const item of cat.items) {
      const existing = await prisma.product.findUnique({
        where: { sku_isDemo: { sku: item.sku, isDemo } },
        select: { id: true },
      });

      if (existing) {
        // Idempotent: never overwrite user-edited prices/stock on existing seeded items
        productsSkippedExisting++;
        continue;
      }

      await prisma.product.create({
        data: {
          name: item.name,
          sku: item.sku,
          barcode: null,
          categoryId: savedCategory.id,
          subCategory: item.subCategory,
          tags: item.tags ?? [],
          currentStock: item.isService ? 0 : (item.currentStock ?? 0),
          minStock: item.isService ? 0 : (item.minStock ?? 5),
          maxStock: 500,
          sellingPrice: item.sellingPrice,
          costPrice: item.costPrice,
          unit: item.unit ?? 'pcs',
          unitType: item.unitType ?? 'piece',
          unitsPerPack: item.unitsPerPack ?? 1,
          isService: Boolean(item.isService ?? cat.isService),
          isCustomPrinting: Boolean(item.isCustomPrinting ?? false),
          rackLocation: item.isService ? 'COUNTER' : 'A1-B1-S1',
          description: `${cat.name} — ${item.subCategory}`,
          isDemo,
        },
      });
      productsCreated++;
    }
  }

  // Recompute accurate productCount for every category without modifying or deleting any existing product
  const allCategories = await prisma.category.findMany({
    where: { isDemo },
    select: { id: true, name: true, _count: { select: { products: true } } },
    orderBy: { name: 'asc' },
  });

  for (const c of allCategories) {
    await prisma.category.update({
      where: { id: c.id },
      data: { productCount: c._count.products },
    });
  }

  const afterCategories = await prisma.category.count({ where: { isDemo } });
  const afterProducts = await prisma.product.count({ where: { isDemo } });

  console.log(`\nSeed complete (ZERO existing records deleted):`);
  console.log(`  Catalog categories upserted: ${categoriesUpserted}`);
  console.log(`  New starter items inserted:  ${productsCreated}`);
  console.log(`  Already existing (skipped):  ${productsSkippedExisting}`);
  console.log(`  Total categories:            ${beforeCategories} -> ${afterCategories}`);
  console.log(`  Total products:              ${beforeProducts} -> ${afterProducts}`);
  console.log('\nPer-category counts:');
  for (const c of allCategories) {
    console.log(`  - ${c.name}: ${c._count.products}`);
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
