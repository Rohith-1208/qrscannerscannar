import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../models/qr_payload_model.dart';
import '../services/api_service.dart';
import '../services/location_service.dart';
import '../utils/app_theme.dart';
import '../utils/haversine.dart';
import 'checklist_screen.dart';

// ==============================================================================
// Screen 4.4: GPS Location Verification (CRITICAL MODULE)
// ==============================================================================

enum LocationState {
  acquiringGps,
  verifying,
  verifiedSuccess,
  outsideLocation,     // distance > allowed radius (Rule 6)
  accuracyInsufficient, // poor satellite lock
  illegalWarning,      // strike 1 or 2 warning
  accountBlocked,      // 3 strikes lockout
  error,
}

class LocationVerificationScreen extends StatefulWidget {
  final QrPayloadModel qrPayload;
  final Map<String, dynamic> systemData;

  const LocationVerificationScreen({
    super.key,
    required this.qrPayload,
    required this.systemData,
  });

  @override
  State<LocationVerificationScreen> createState() => _LocationVerificationScreenState();
}

class _LocationVerificationScreenState extends State<LocationVerificationScreen> {
  LocationState _state = LocationState.acquiringGps;
  String? _errorMessage;
  int _strikeNumber = 1;

  Position? _currentPosition;

  @override
  void initState() {
    super.initState();
    _startLocationVerification();
  }

  Future<void> _startLocationVerification() async {
    setState(() {
      _state = LocationState.acquiringGps;
      _errorMessage = null;
    });

    // 1. Obtain GPS Position and check accuracy
    final LocationResult locResult = await LocationService.getCurrentLocation();

    if (!locResult.isSuccess) {
      if (locResult.isAccuracyInsufficient) {
        _currentPosition = locResult.position;
        setState(() {
          _state = LocationState.accuracyInsufficient;
          _errorMessage = locResult.errorMessage;
        });
      } else {
        setState(() {
          _state = LocationState.error;
          _errorMessage = locResult.errorMessage ?? 'Unable to acquire GPS fix.';
        });
      }
      return;
    }

    final Position position = locResult.position!;
    _currentPosition = position;

    // CHECK ILLEGAL 1: Android Mock / Fake GPS Provider
    if (locResult.isMocked || position.isMocked) {
      final Map<String, dynamic> viol = await ApiService.verifyLocation(
        systemId: widget.qrPayload.systemId,
        agentLatitude: position.latitude,
        agentLongitude: position.longitude,
        agentAltitude: position.altitude,
        gpsAccuracy: position.accuracy,
        qrSignature: widget.qrPayload.signature,
        qrVersion: widget.qrPayload.version,
        isMocked: true,
      );

      if (!mounted) return;

      if (viol['account_blocked'] == true || viol['blocked'] == true) {
        setState(() {
          _state = LocationState.accountBlocked;
          _errorMessage = viol['error'] ?? 'Account Suspended: You have been blocked due to multiple security violations. Please visit the College Administrator to unlock your account.';
        });
      } else {
        setState(() {
          _state = LocationState.illegalWarning;
          _strikeNumber = viol['strike_number'] ?? 1;
          _errorMessage = viol['error'] ?? 'Security Warning: Fake GPS / Mock Location detected. Real physical satellite lock required.';
        });
      }
      return;
    }

    setState(() {
      _state = LocationState.verifying;
    });

    // 2. Calculate Distance using Haversine formula
    final double distance = HaversineCalculator.calculateDistance(
      lat1: position.latitude,
      lon1: position.longitude,
      lat2: widget.qrPayload.latitude,
      lon2: widget.qrPayload.longitude,
    );

    // 3. Compare with permitted radius and altitude tolerance (floor level)
    final double allowedRadius = widget.qrPayload.radius;
    final bool isHorizValid = distance <= allowedRadius;

    // Check vertical floor altitude if system has registered altitude (> 0)
    // Note: If altitude difference > 35m, it indicates a GPS datum difference (ellipsoidal vs relative floor height)
    bool isAltValid = true;
    if (widget.qrPayload.altitude > 0 && position.altitude != 0.0) {
      final double altDiff = (position.altitude - widget.qrPayload.altitude).abs();
      if (altDiff <= 35.0 && altDiff > 5.5) {
        isAltValid = false;
      }
    }

    if (isHorizValid && isAltValid) {
      // 4. Double check with Backend API for server-side verification evidence
      final Map<String, dynamic> backendVerify = await ApiService.verifyLocation(
        systemId: widget.qrPayload.systemId,
        agentLatitude: position.latitude,
        agentLongitude: position.longitude,
        agentAltitude: position.altitude,
        gpsAccuracy: position.accuracy,
        qrSignature: widget.qrPayload.signature,
        qrVersion: widget.qrPayload.version,
        isMocked: false,
      );

      if (!mounted) return;

      if (backendVerify['blocked'] == true || backendVerify['account_blocked'] == true) {
        setState(() {
          _state = LocationState.accountBlocked;
          _errorMessage = backendVerify['error'] ?? 'Account Suspended: You have been blocked due to multiple security violations. Please visit the College Administrator to unlock your account.';
        });
        return;
      }

      if (backendVerify['illegal'] == true) {
        setState(() {
          _state = LocationState.illegalWarning;
          _strikeNumber = backendVerify['strike_number'] ?? 1;
          _errorMessage = backendVerify['error'] ?? 'Security Warning: Illegal activity detected.';
        });
        return;
      }

      if (backendVerify['success'] == true && backendVerify['verified'] == true) {
        setState(() {
          _state = LocationState.verifiedSuccess;
        });
      } else if (backendVerify['accuracy_insufficient'] == true) {
        setState(() {
          _state = LocationState.accuracyInsufficient;
          _errorMessage = backendVerify['error'];
        });
      } else {
        // Server rejected location proximity or floor mismatch - Rule 6
        setState(() {
          _state = LocationState.outsideLocation;
        });
      }
    } else {
      // Outside radius or wrong floor level - Rule 6
      setState(() {
        _state = LocationState.outsideLocation;
      });
    }
  }

  void _proceedToChecklist() {
    if (_state != LocationState.verifiedSuccess || _currentPosition == null) return;

    Navigator.pushReplacement(
      context,
      MaterialPageRoute(
        builder: (_) => ChecklistScreen(
          systemId: widget.qrPayload.systemId,
          equipmentName: widget.systemData['equipment_name'] ?? 'Equipment',
          equipmentType: widget.systemData['equipment_type'] ?? 'Desktop Computer',
          department: widget.systemData['department'] ?? '',
          roomNumber: widget.systemData['room_number'] ?? '',
          agentPosition: _currentPosition!,
          qrSignature: widget.qrPayload.signature,
          qrVersion: widget.qrPayload.version,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Location Verification'),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // ================================================================
              // CASE 0A: ACCOUNT BLOCKED / SUSPENDED (3-STRIKE LOCKOUT)
              // ================================================================
              if (_state == LocationState.accountBlocked) ...[
                const Spacer(),
                Center(
                  child: Container(
                    width: 90,
                    height: 90,
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEE2E2),
                      shape: BoxShape.circle,
                      border: Border.all(color: const Color(0xFFEF4444), width: 3),
                    ),
                    child: const Icon(
                      Icons.lock_person_rounded,
                      color: AppTheme.dangerRed,
                      size: 50,
                    ),
                  ),
                ),
                const SizedBox(height: 24),
                const Text(
                  'Account Suspended',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w900,
                    color: AppTheme.dangerRed,
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFEF2F2),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFFECACA)),
                  ),
                  child: Text(
                    _errorMessage ?? 'You have been blocked due to multiple security violations. Please visit the College Administrator to unlock your account.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF991B1B),
                      height: 1.4,
                    ),
                  ),
                ),
                const Spacer(),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.dangerRed,
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                  onPressed: () {
                    Navigator.of(context).popUntil((route) => route.isFirst);
                  },
                  child: const Text('Exit to Login', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                ),
              ]

              // ================================================================
              // CASE 0B: ILLEGAL WARNING (ATTEMPT X OF 3)
              // ================================================================
              else if (_state == LocationState.illegalWarning) ...[
                const Spacer(),
                Center(
                  child: Container(
                    width: 90,
                    height: 90,
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFFBEB),
                      shape: BoxShape.circle,
                      border: Border.all(color: const Color(0xFFF59E0B), width: 3),
                    ),
                    child: const Icon(
                      Icons.warning_amber_rounded,
                      color: Color(0xFFD97706),
                      size: 52,
                    ),
                  ),
                ),
                const SizedBox(height: 24),
                Text(
                  'Security Warning [Attempt $_strikeNumber of 3]',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFFB45309),
                  ),
                ),
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFFFBEB),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFFDE68A)),
                  ),
                  child: Text(
                    _errorMessage ?? 'Illegal activity detected (Fake GPS / Mock Location). Continued violations will permanently lock your account.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF92400E),
                      height: 1.4,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                const Text(
                  'Notice: 3 security violations will permanently suspend your service agent credentials.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 12, color: AppTheme.textMuted),
                ),
                const Spacer(),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFD97706),
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                  onPressed: () => Navigator.pop(context),
                  child: const Text('I Understand - Return', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                ),
              ]

              // ================================================================
              // CASE 1: OUTSIDE PERMITTED LOCATION (RULE 6 ENFORCEMENT)
              // IMPORTANT UI REQUIREMENT:
              // Display ONLY: "Not in correct location"
              // Do NOT display coordinates, distance, or technical info.
              // ================================================================
              else if (_state == LocationState.outsideLocation) ...[
                const Spacer(),
                Center(
                  child: Container(
                    width: 80,
                    height: 80,
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEE2E2),
                      shape: BoxShape.circle,
                      border: Border.all(color: const Color(0xFFFCA5A5), width: 2),
                    ),
                    child: const Icon(
                      Icons.location_off_rounded,
                      color: AppTheme.dangerRed,
                      size: 44,
                    ),
                  ),
                ),
                const SizedBox(height: 28),
                const Text(
                  'Not in correct location',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.dangerRed,
                    letterSpacing: -0.2,
                  ),
                ),
                const Spacer(),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: AppTheme.primaryBlue),
                  onPressed: _startLocationVerification,
                  child: const Text('Retry Location Check'),
                ),
                const SizedBox(height: 12),
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('Back to Dashboard'),
                ),
              ]

              // ================================================================
              // CASE 2: VERIFIED SUCCESS (RULE 8: ALLOW ACCESS TO CHECKLIST)
              // ================================================================
              else if (_state == LocationState.verifiedSuccess) ...[
                const Spacer(),
                Center(
                  child: Container(
                    width: 88,
                    height: 88,
                    decoration: BoxDecoration(
                      color: const Color(0xFFECFDF5),
                      shape: BoxShape.circle,
                      border: Border.all(color: const Color(0xFFA7F3D0), width: 2),
                    ),
                    child: const Icon(
                      Icons.check_circle_rounded,
                      color: AppTheme.successGreen,
                      size: 52,
                    ),
                  ),
                ),
                const SizedBox(height: 24),
                const Text(
                  'Location Verified',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.successGreen,
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  'Physically present at ${widget.qrPayload.systemId}\n'
                  '${widget.systemData['equipment_name'] ?? ''} (${widget.systemData['room_number'] ?? ''})',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 14,
                    color: AppTheme.textMuted,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const Spacer(),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.successGreen,
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                  onPressed: _proceedToChecklist,
                  child: const Text(
                    'Open Maintenance Checklist →',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                ),
              ]

              // ================================================================
              // CASE 3: INSUFFICIENT GPS ACCURACY (RULE 7)
              // ================================================================
              else if (_state == LocationState.accuracyInsufficient) ...[
                const Spacer(),
                Center(
                  child: Container(
                    width: 80,
                    height: 80,
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF3C7),
                      shape: BoxShape.circle,
                      border: Border.all(color: const Color(0xFFFDE68A), width: 2),
                    ),
                    child: const Icon(
                      Icons.satellite_alt_rounded,
                      color: AppTheme.warningOrange,
                      size: 42,
                    ),
                  ),
                ),
                const SizedBox(height: 24),
                const Text(
                  'Waiting for Reliable GPS Fix',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w700,
                    color: AppTheme.warningOrange,
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  _errorMessage ?? 'GPS signal is currently weak. Please move slightly near a window or open space and tap retry.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 14, color: AppTheme.textMuted),
                ),
                const Spacer(),
                ElevatedButton(
                  onPressed: _startLocationVerification,
                  child: const Text('Retry Location Reading'),
                ),
                const SizedBox(height: 12),
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('Cancel'),
                ),
              ]

              // ================================================================
              // CASE 4: ACQUIRING GPS OR VERIFYING (LOADING)
              // ================================================================
              else if (_state == LocationState.acquiringGps || _state == LocationState.verifying) ...[
                const Spacer(),
                const Center(
                  child: SizedBox(
                    width: 56,
                    height: 56,
                    child: CircularProgressIndicator(
                      strokeWidth: 3.5,
                      color: AppTheme.primaryBlue,
                    ),
                  ),
                ),
                const SizedBox(height: 28),
                Text(
                  _state == LocationState.acquiringGps
                      ? 'Acquiring High-Accuracy GPS...'
                      : 'Verifying Physical Distance (Haversine)...',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    color: AppTheme.textDark,
                  ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Confirming physical proximity within 10 metres',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13, color: AppTheme.textMuted),
                ),
                const Spacer(),
              ]

              // ================================================================
              // CASE 5: GENERIC ERROR (PERMISSION / SENSOR DISABLED)
              // ================================================================
              else ...[
                const Spacer(),
                const Icon(Icons.error_outline_rounded, color: AppTheme.dangerRed, size: 54),
                const SizedBox(height: 18),
                const Text(
                  'Location Access Error',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: AppTheme.dangerRed),
                ),
                const SizedBox(height: 10),
                Text(
                  _errorMessage ?? 'An error occurred while accessing device location.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 13, color: AppTheme.textMuted),
                ),
                const Spacer(),
                ElevatedButton(
                  onPressed: _startLocationVerification,
                  child: const Text('Try Again'),
                ),
                const SizedBox(height: 12),
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('Back'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
