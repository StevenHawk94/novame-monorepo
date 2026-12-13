import ExpoModulesCore
import Foundation
import OSLog
import StoreKit
import UIKit

public final class CoinStoreKitModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BurrowCoinStoreKit")

    AsyncFunction("prepare") { (storefront: String) in
      try await CoinStoreKit.shared.prepare(storefront: storefront)
    }
    AsyncFunction("purchase") { (sku: String, userID: String, storefront: String) in
      try await CoinStoreKit.shared.purchase(sku: sku, userID: userID, storefront: storefront)
    }
  }
}

@MainActor
private final class CoinStoreKit {
  static let shared = CoinStoreKit()
  private static let ids = ["burrow.coin.200", "burrow.coin.400", "burrow.coin.1000"]
  private let log = Logger(subsystem: "com.novame.app", category: "CoinStoreKit")
  private var products: [String: Product] = [:]
  private var storefront: String?
  private var loadedAt: TimeInterval = 0
  private var request: (id: UUID, storefront: String, task: Task<[String: String], Error>)?
  private var purchasing = false

  func prepare(storefront: String) async throws -> [String: String] {
    let currentProducts = self.storefront == storefront && ProcessInfo.processInfo.systemUptime - loadedAt < 300
      ? products : [:]
    let missing = Self.ids.filter { currentProducts[$0] == nil }
    if missing.isEmpty { return currentProducts.mapValues(\.displayPrice) }
    if let current = request {
      if current.storefront == storefront {
        return try await current.task.value
      }
      // The new storefront takes ownership; the superseded query cannot publish.
      current.task.cancel()
    }
    let id = UUID()
    let task = Task { () throws -> [String: String] in
      defer { if request?.id == id { request = nil } }
      let loaded = try await Product.products(for: missing).filter { $0.type == .consumable }
      try Task.checkCancellation()
      guard request?.id == id else { throw CancellationError() }
      products = currentProducts.merging(Dictionary(uniqueKeysWithValues: loaded.map { ($0.id, $0) })) { _, new in new }
      self.storefront = storefront
      loadedAt = ProcessInfo.processInfo.systemUptime
      return products.mapValues(\.displayPrice)
    }
    request = (id, storefront, task)
    return try await task.value
  }

  func purchase(sku: String, userID: String, storefront: String) async throws -> [String: Any] {
    guard !purchasing else { return ["state": "busy"] }
    guard AppStore.canMakePayments, let token = UUID(uuidString: userID) else {
      return ["state": "unavailable"]
    }
    guard self.storefront == storefront, let product = products[sku] else {
      return ["state": "unavailable"]
    }
    guard UIApplication.shared.applicationState == .active,
          let window = UIApplication.shared.connectedScenes
            .compactMap({ $0 as? UIWindowScene })
            .filter({ $0.activationState == .foregroundActive })
            .flatMap(\.windows).first(where: \.isKeyWindow),
          let scene = window.windowScene,
          var presenter = window.rootViewController else { return ["state": "unavailable"] }
    while let presented = presenter.presentedViewController, !presented.isBeingDismissed {
      presenter = presented
    }
    guard presenter.viewIfLoaded?.window === window else { return ["state": "unavailable"] }

    purchasing = true
    defer { purchasing = false }
    let options: Set<Product.PurchaseOption> = [.appAccountToken(token)]
    log.info("Requesting StoreKit confirmation for \(sku, privacy: .public)")
    let result: Product.PurchaseResult
    do {
      if #available(iOS 18.2, *) {
        result = try await product.purchase(confirmIn: presenter, options: options)
      } else if #available(iOS 17.0, *) {
        result = try await product.purchase(confirmIn: scene, options: options)
      } else {
        result = try await product.purchase(options: options)
      }
    } catch StoreKitError.userCancelled {
      return ["state": "cancelled"]
    } catch StoreKitError.notAvailableInStorefront {
      return ["state": "unavailable"]
    }
    switch result {
    case .success(let verification):
      guard case .verified(let transaction) = verification else { return ["state": "unverified"] }
      return [
        "state": "purchased",
        "purchase": [
          "id": String(transaction.id),
          "transactionId": String(transaction.id),
          "productId": transaction.productID,
          "purchaseToken": verification.jwsRepresentation,
          "appAccountToken": transaction.appAccountToken?.uuidString ?? "",
          "quantity": transaction.purchasedQuantity,
          "transactionDate": transaction.purchaseDate.timeIntervalSince1970 * 1000,
          "purchaseState": "purchased",
          "isAutoRenewing": false,
          "platform": "ios",
          "store": "apple"
        ]
      ]
    case .pending:
      return ["state": "pending"]
    case .userCancelled:
      return ["state": "cancelled"]
    @unknown default:
      return ["state": "unverified"]
    }
  }
}
