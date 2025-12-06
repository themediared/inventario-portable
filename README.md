# Portable Equipment Inventory System

A 100% portable equipment inventory management system that runs entirely in the browser. No server required!

## Features

- ✅ **Fully Portable**: Runs directly from `index.html` - no server needed
- 📁 **JSON File Storage**: Data stored in a physical JSON file using File System Access API
- 📸 **Image Management**: Save images to local directory or store as base64
- 📊 **Dashboard**: Statistics, charts, and recent equipment overview
- 🔍 **Search Functionality**: Quick search by brand, model, or type
- 📄 **PDF Export**: Export inventory to PDF with images and proper formatting
- 🎨 **Modern UI**: Clean, responsive design with SweetAlert2 notifications
- 📱 **Mobile Friendly**: Works on desktop and mobile devices

## Technologies

- **Pure JavaScript** (Vanilla JS)
- **IndexedDB** (fallback to localStorage)
- **File System Access API** for local file storage
- **jsPDF** for PDF generation
- **Chart.js** for dashboard charts
- **SweetAlert2** for modern alerts

## Getting Started

1. Simply open `index.html` in a modern browser (Chrome, Edge, Firefox, Safari)
2. The application will automatically initialize
3. On first save, you'll be prompted to create/select a JSON file for data storage
4. Start adding equipment!

## Usage

### Adding Equipment

1. Click "➕ Add Equipment" button
2. Fill in the form:
   - Brand (with autocomplete for popular US tool brands)
   - Model
   - Type
   - Power Source (Battery, Electric, Gasoline, Manual)
   - Condition (New, Good, Fair, Poor, Not Working)
   - Photo (drag & drop or click to upload)
3. Click "💾 Save" or "💾 Save & Continue"

### Managing Data

- **Select JSON File**: Click the "📁" button in the header to select or create a JSON file
- **Export to PDF**: Click "📥 Export PDF" to generate a PDF report
- **Search**: Use the search bar in the dashboard to filter equipment

## File Structure

```
inventario-portable/
├── index.html          # Main HTML file
├── app.js              # Application logic
├── style.css           # Styles
├── inventario.json     # Data file (created automatically)
└── README.md           # This file
```

## Browser Compatibility

- ✅ Chrome/Edge 86+
- ✅ Firefox 89+
- ✅ Safari 15.2+

**Note**: File System Access API is required for local file storage. If not available, data will be stored in browser localStorage as a fallback.

## License

This project is open source and available for personal and commercial use.

## Contributing

Feel free to submit issues, fork the repository, and create pull requests.

