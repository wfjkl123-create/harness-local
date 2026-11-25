import AppKit
import Foundation
import Vision

func imageCG(_ url: URL) -> CGImage? {
    guard let image = NSImage(contentsOf: url) else { return nil }
    var rect = NSRect(origin: .zero, size: image.size)
    return image.cgImage(forProposedRect: &rect, context: nil, hints: nil)
}

let arguments = CommandLine.arguments.dropFirst()
guard arguments.count == 1 else {
    fputs("usage: swift scripts/detect-face-rectangles.swift <png-directory>\n", stderr)
    exit(2)
}
let directory = URL(fileURLWithPath: String(arguments[arguments.startIndex]))
let files = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
    .filter { $0.pathExtension.lowercased() == "png" }
    .sorted { $0.lastPathComponent < $1.lastPathComponent }
var output: [[String: Any]] = []
for url in files {
    guard let image = imageCG(url) else { continue }
    let request = VNDetectFaceRectanglesRequest()
    let handler = VNImageRequestHandler(cgImage: image, orientation: .up, options: [:])
    try handler.perform([request])
    let faces = (request.results ?? []).map { face -> [String: Double] in
        let box = face.boundingBox
        return [
            "x": box.origin.x * Double(image.width),
            "y": (1.0 - box.origin.y - box.height) * Double(image.height),
            "width": box.width * Double(image.width),
            "height": box.height * Double(image.height)
        ]
    }
    output.append(["file": url.lastPathComponent, "faces": faces])
}
let data = try JSONSerialization.data(withJSONObject: output, options: [.prettyPrinted, .sortedKeys])
FileHandle.standardOutput.write(data)
FileHandle.standardOutput.write("\n".data(using: .utf8)!)
