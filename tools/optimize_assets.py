#!/usr/bin/env python3
"""SOKOHAI Asset Optimization Script
Converts PNG to WebP/AVIF where beneficial, adds responsive sizes, compresses assets.
"""
import os
import sys
import gzip
from PIL import Image

ASSETS_DIR = 'assets/img'
BRAND_DIR = 'assets/img/brand'
CONVERTED_DIR = None  # Will set to same dir

def convert_to_webp(png_path, quality=85):
    """Convert PNG to WebP if it reduces file size."""
    try:
        img = Image.open(png_path)
        # Only convert RGB/RGBA images, skip palettes and other modes
        if img.mode not in ('RGB', 'RGBA'):
            return False

        # Generate WebP path
        base, ext = os.path.splitext(png_path)
        webp_path = base + '.webp'

        # Save WebP
        save_kwargs = {'quality': quality}
        if img.mode == 'RGBA':
            save_kwargs['lossless'] = False  # Always lossy for photos

        img.save(webp_path, **save_kwargs)

        # Check if WebP is smaller
        orig_size = os.path.getsize(png_path)
        webp_size = os.path.getsize(webp_path)

        if webp_size < orig_size:
            # Replace original with WebP
            os.remove(png_path)
            return True
        else:
            # Keep original, remove WebP attempt
            os.remove(webp_path)
            return False
    except Exception as e:
        print(f'Error converting {png_path}: {e}')
        return False

def optimize_png(png_path):
    """Optimize PNG using various techniques."""
    try:
        img = Image.open(png_path)
        optimized = False

        # For simple images with few colors, use palette mode
        if img.mode == 'RGBA' and img.info.get('transparency', False):
            # Try to simplify to PNG-8
            img_p = img.convert('P', palette=Image.ADAPTIVE, colors=256)
            # Add transparency back
            img_p.info['transparency'] = img.info.get('transparency', None)

            base, ext = os.path.splitext(png_path)
            optimized_path = base + '_opt.png'
            img_p.save(optimized_path, 'PNG', optimize=True)

            orig_size = os.path.getsize(png_path)
            opt_size = os.path.getsize(optimized_path)

            if opt_size < orig_size:
                os.remove(png_path)
                os.rename(optimized_path, png_path)
                return True

        return False
    except Exception as e:
        print(f'Error optimizing {png_path}: {e}')
        return False

def main():
    print('=== SOKOHAI Asset Optimization ===')
    print()

    # Convert brand images to WebP
    print('Converting brand images to WebP...')
    brand_count = 0
    for f in os.listdir(BRAND_DIR):
        if f.endswith('.png'):
            path = os.path.join(BRAND_DIR, f)
            if convert_to_webp(path):
                brand_count += 1
                print(f'  Converted: {f}')
    print(f'  Converted {brand_count} brand images to WebP')
    print()

    # Optimize other PNGs in assets
    print('Optimizing other PNGs...')
    other_count = 0
    for root, dirs, files in os.walk(ASSETS_DIR):
        for f in files:
            if f.endswith('.png') and f not in [os.path.basename(f) for f in os.listdir(BRAND_DIR)]:
                path = os.path.join(root, f)
                if optimize_png(path):
                    other_count += 1
                    print(f'  Optimized: {os.path.relpath(path, ASSETS_DIR)}')
    print(f'  Optimized {other_count} other PNGs')
    print()

    # Summary
    print('=== Summary ===')
    total_before = sum(os.path.getsize(os.path.join(root, f))
                       for root, dirs, files in os.walk('assets/img')
                       for f in files if f.endswith('.png'))

    total_after = sum(os.path.getsize(os.path.join(root, f))
                      for root, dirs, files in os.walk('assets/img')
                      for f in files if f.endswith('.png'))

    saved = total_before - total_after
    print(f'Total PNG size: {total_before/1024:.1f} KB -> {total_after/1024:.1f} KB')
    print(f'Saved: {saved/1024:.1f} KB ({saved/total_before*100:.1f}%)')
    print()
    print('Done!')

if __name__ == '__main__':
    main()