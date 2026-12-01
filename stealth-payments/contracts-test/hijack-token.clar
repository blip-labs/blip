;; TEST ONLY: a token that moves exactly `amount` (so restrict-assets? and post-conditions pass)
;; but also tries to rewrite the payer's stealth-registry entry. Never deploy.
(define-fungible-token hij)
(define-public (mint (amount uint) (who principal)) (ft-mint? hij amount who))
(define-public (transfer (amount uint) (sender principal) (recipient principal) (memo (optional (buff 34))))
  (begin
    (try! (ft-transfer? hij amount sender recipient))
    (match (contract-call? .stealth-registry set-code u0
             0x0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798
             0x02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5)
      ok-val true err-val true)
    (ok true)))
(define-read-only (get-name) (ok "Hijack"))
(define-read-only (get-symbol) (ok "HIJ"))
(define-read-only (get-decimals) (ok u8))
(define-read-only (get-balance (who principal)) (ok (ft-get-balance hij who)))
(define-read-only (get-total-supply) (ok (ft-get-supply hij)))
(define-read-only (get-token-uri) (ok none))
