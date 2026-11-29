// ==============================================================================
// Application Constants
// ==============================================================================

class AppConstants {
  static const String appName = 'College SysMaint';
  static const String appVersion = '1.0.0';

  // Default Backend URL:
  // - Hosted production URL on sacasai.in
  // - Can also be changed via in-app Settings gear
  static const String defaultBaseUrl = 'https://sacasai.in/service_engineer/college_maintenance_backend';

  // Business Rules
  static const double permittedRadiusMetres = 50.0;
  static const double maxAcceptableGpsAccuracyMetres = 100.0;

  // Storage Keys
  static const String keyAuthToken = 'auth_token';
  static const String keyAgentData = 'agent_data';
  static const String keyServerUrl = 'custom_server_url';
}
