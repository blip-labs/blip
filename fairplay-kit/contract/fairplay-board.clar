;; Fair Play Kit: scoreboard contract.
;; Stores one fingerprint (SHA-256 of the week's top scores) per week, written once and never changed.
;; Only the deployer can seal a week, and a sealed week can never be overwritten, not even by the deployer.
;; Weeks are sealed in order from FIRST-WEEK (fixed at deploy), one after another, and only once they are over, so a
;; wrong week number can't be sealed and block the real week forever.
;; Anyone can read a week, check a fingerprint, or read the Bitcoin block hash a map was made from.

(define-constant OWNER tx-sender)
(define-constant ERR-NOT-OWNER (err u100))
(define-constant ERR-ALREADY-SEALED (err u101))
(define-constant ERR-EMPTY (err u102))
(define-constant ERR-WRONG-WEEK (err u103))
(define-constant ERR-NOT-OVER (err u104))

;; Week numbers count whole weeks from Monday 5 Jan 2026 00:00 UTC (week 0), the same as the kit's weekOf().
(define-constant WEEK-ZERO u1767571200)
(define-constant WEEK-SECONDS u604800)

(define-map weeks
  uint
  { root: (buff 32), entries: uint, top-score: uint, sealed-at: uint })

;; The first week this board will ever seal. SET THIS BEFORE DEPLOYING: it is fixed at deploy, so there is no first
;; seal that could take any past week. Week 44 starts Monday 9 Nov 2026 00:00 UTC.
(define-constant FIRST-WEEK u44)

;; The week that must be sealed next: FIRST-WEEK at deploy, then always the last sealed week plus one.
(define-data-var next-week uint FIRST-WEEK)

;; The week the chain's clock is in now. A week can only be sealed once it is over (below this number).
(define-read-only (current-week)
  (/ (- stacks-block-time WEEK-ZERO) WEEK-SECONDS))

(define-read-only (get-next-week)
  (var-get next-week))

;; Seal a week. contract-caller (not tx-sender) so another contract can't trick the owner into sealing.
;; A quiet week is sealed with entries u0 and top-score u0, so the chain of weeks never stalls.
(define-public (seal-week (week uint) (root (buff 32)) (entries uint) (top-score uint))
  (begin
    (asserts! (is-eq contract-caller OWNER) ERR-NOT-OWNER)
    (asserts! (or (> entries u0) (is-eq top-score u0)) ERR-EMPTY)
    (asserts! (is-none (map-get? weeks week)) ERR-ALREADY-SEALED)
    (asserts! (is-eq week (var-get next-week)) ERR-WRONG-WEEK)
    (asserts! (< week (current-week)) ERR-NOT-OVER)
    (map-insert weeks week { root: root, entries: entries, top-score: top-score, sealed-at: stacks-block-height })
    (var-set next-week (+ week u1))
    (print { event: "seal-week", week: week, root: root, entries: entries, top-score: top-score })
    (ok true)))

(define-read-only (get-week (week uint))
  (map-get? weeks week))

;; true when `root` is exactly what was sealed for `week`
(define-read-only (check-week (week uint) (root (buff 32)))
  (match (map-get? weeks week) w (is-eq (get root w) root) false))

;; The Bitcoin block hash at a height, read by the chain itself: lets anyone check a map's seed on-chain.
(define-read-only (bitcoin-block-hash (height uint))
  (get-burn-block-info? header-hash height))
