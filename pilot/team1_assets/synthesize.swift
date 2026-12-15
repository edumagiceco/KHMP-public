// Read one local prompt and return the on-device model's qualitative assessment.
import Foundation
import FoundationModels

guard case .available = SystemLanguageModel.default.availability else {
    FileHandle.standardError.write(Data("On-device language model unavailable".utf8))
    exit(1)
}
let prompt = String(decoding: FileHandle.standardInput.readDataToEndOfFile(), as: UTF8.self)
let session = LanguageModelSession(model: .default)
let response = try await session.respond(to: prompt, options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 300))
print(response.content)
