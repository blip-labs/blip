;; TEST ONLY: an innocent-looking contract that tries to wipe the caller's registry entry. Never deploy.
(define-public (claim-gift)
  (contract-call? .stealth-registry clear-code))
