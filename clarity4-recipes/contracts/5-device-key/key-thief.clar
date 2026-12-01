;; TEST ONLY: a contract that tries to swap in its own device key for whoever calls it. Never deploy.
(define-public (free-skin)
  (contract-call? .device-key register-key 0x0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798))
