import AppKit
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

enum ForegroundError: Error, CustomStringConvertible {
    case usage
    case imageLoad(String)
    case noForeground
    case render
    case write(String)

    var description: String {
        switch self {
        case .usage:
            return "usage: remove_foreground_background.swift <input> <output>"
        case .imageLoad(let path):
            return "could not load image: \(path)"
        case .noForeground:
            return "Vision returned no foreground instances"
        case .render:
            return "could not render transparent PNG"
        case .write(let path):
            return "could not write output: \(path)"
        }
    }
}

func loadCGImage(_ path: String) throws -> CGImage {
    let url = URL(fileURLWithPath: path) as CFURL
    guard
        let source = CGImageSourceCreateWithURL(url, nil),
        let image = CGImageSourceCreateImageAtIndex(source, 0, [
            kCGImageSourceShouldCacheImmediately: true
        ] as CFDictionary)
    else {
        throw ForegroundError.imageLoad(path)
    }
    return image
}

func makeMaskedImage(_ image: CGImage, maskBuffer: CVPixelBuffer) throws -> CGImage {
    let width = image.width
    let height = image.height
    guard CVPixelBufferGetWidth(maskBuffer) == width,
          CVPixelBufferGetHeight(maskBuffer) == height else {
        throw ForegroundError.render
    }

    let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    guard let bitmap = CGContext(
        data: &pixels,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: width * 4,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else {
        throw ForegroundError.render
    }
    bitmap.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))

    CVPixelBufferLockBaseAddress(maskBuffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(maskBuffer, .readOnly) }
    guard let maskBase = CVPixelBufferGetBaseAddress(maskBuffer) else {
        throw ForegroundError.render
    }
    let maskBytesPerRow = CVPixelBufferGetBytesPerRow(maskBuffer)
    let pixelFormat = CVPixelBufferGetPixelFormatType(maskBuffer)
    let mask8 = maskBase.assumingMemoryBound(to: UInt8.self)
    let mask32 = maskBase.assumingMemoryBound(to: Float32.self)

    func alphaAt(x: Int, y: Int) throws -> Int {
        if pixelFormat == kCVPixelFormatType_OneComponent8 {
            return Int(mask8[y * maskBytesPerRow + x])
        }
        if pixelFormat == kCVPixelFormatType_OneComponent32Float {
            let stride = maskBytesPerRow / MemoryLayout<Float32>.stride
            let value = max(0, min(1, mask32[y * stride + x]))
            return Int((value * 255).rounded())
        }
        throw ForegroundError.render
    }

    for y in 0..<height {
        let pixelRow = y * width * 4
        for x in 0..<width {
            let alpha = try alphaAt(x: x, y: y)
            let offset = pixelRow + x * 4
            pixels[offset] = UInt8(Int(pixels[offset]) * alpha / 255)
            pixels[offset + 1] = UInt8(Int(pixels[offset + 1]) * alpha / 255)
            pixels[offset + 2] = UInt8(Int(pixels[offset + 2]) * alpha / 255)
            pixels[offset + 3] = UInt8(alpha)
        }
    }

    let data = Data(pixels) as CFData
    guard let provider = CGDataProvider(data: data),
          let output = CGImage(
              width: width,
              height: height,
              bitsPerComponent: 8,
              bitsPerPixel: 32,
              bytesPerRow: width * 4,
              space: colorSpace,
              bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
              provider: provider,
              decode: nil,
              shouldInterpolate: true,
              intent: .defaultIntent
          ) else {
        throw ForegroundError.render
    }
    return output
}

func writePNG(_ image: CGImage, to path: String) throws {
    let url = URL(fileURLWithPath: path)
    try FileManager.default.createDirectory(
        at: url.deletingLastPathComponent(),
        withIntermediateDirectories: true
    )
    guard let destination = CGImageDestinationCreateWithURL(
        url as CFURL,
        UTType.png.identifier as CFString,
        1,
        nil
    ) else {
        throw ForegroundError.write(path)
    }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else {
        throw ForegroundError.write(path)
    }
}

do {
    guard CommandLine.arguments.count == 3 else { throw ForegroundError.usage }
    let inputPath = CommandLine.arguments[1]
    let outputPath = CommandLine.arguments[2]
    let cgImage = try loadCGImage(inputPath)

    let handler = VNImageRequestHandler(cgImage: cgImage, orientation: .up)
    let request = VNGenerateForegroundInstanceMaskRequest()
    try handler.perform([request])
    guard let observation = request.results?.first, !observation.allInstances.isEmpty else {
        throw ForegroundError.noForeground
    }

    let maskBuffer = try observation.generateScaledMaskForImage(
        forInstances: observation.allInstances,
        from: handler
    )
    let output = try makeMaskedImage(cgImage, maskBuffer: maskBuffer)
    try writePNG(output, to: outputPath)
    print("wrote \(outputPath) (\(cgImage.width)x\(cgImage.height), instances=\(observation.allInstances.count))")
} catch {
    fputs("\(error)\n", stderr)
    exit(1)
}
