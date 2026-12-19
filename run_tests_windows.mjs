#!/usr/bin/env node
/**
 * Windows-compatible test runner for SokoHai.
 * Executes the full test inventory from package.json scripts.test,
 * one test at a time, stopping on genuine failures.
 *
 * Handles Windows-specific issues:
 * - python3 -> python where python3 isn't in PATH
 * - /dev/null -> NUL (Windows) or redirect to a temp file
 * - Uses cmd.exe compatible syntax
 */

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const __dirname = resolve();
const projectDir = __dirname;

// The complete test inventory from package.json scripts.test
const testInventory = [
  // [store-setup]
  () => runNodeTest('tools/test_store_setup_state.mjs'),
  // [nego]
  () => runNodeTest('tools/test_nego_form.mjs'),
  () => runNodeTest('tools/test_negotiation_engine.mjs'),
  () => runNodeTest('tools/test_negotiation_dom.mjs'),
  // [chat-ui]
  () => runNodeTest('tools/test_chat_header_sides.mjs'),
  () => runNodeTest('tools/test_chat_metadata_listener_error.mjs'),
  // [logistics-market]
  () => runNodeTest('tools/test_logistics_market.mjs'),
  // [cards]
  () => runNodeTest('tools/test_commerce_cards.mjs'),
  // [flow]
  () => runNodeTest('tools/test_commerce_flow.mjs'),
  // [matcher]
  () => runNodeTest('tools/test_route_matcher.mjs'),
  // [delivery-flow]
  () => runNodeTest('tools/test_delivery_nego_flow.mjs'),
  // [routing]
  () => runNodeTest('tools/test_routing.mjs'),
  // [tokenbox]
  () => runNodeTest('tools/test_token_inbox.mjs'),
  // [showcase]
  () => runNodeTest('tools/test_showcase.mjs'),
  // [cards]
  () => runNodeTest('tools/test_chat_commerce_cards.mjs'),
  // [market-ranking] && [market visual contract]
  () => {
    runNodeTest('tools/test_market_ranking.mjs');
    runNodeTest('tools/test_market_visual_contract.mjs');
  },
  // [creative]
  () => runNodeTest('tools/test_creative_system.mjs'),
  // [creator-upgrade]
  () => runNodeTest('tools/test_creator_studio_upgrade.mjs'),
  // [noncanvas-mvp]
  () => runNodeTest('tools/test_noncanvas_ad_designer.mjs'),
  // Main test sequence from package.json
  () => runNodeTest('tools/test_business_os_stage1a.mjs'),
  () => runNodeTest('tools/test_wholesale_price_core.mjs'),
  () => runNodeTest('tools/test_open_market_offers.mjs'),
  () => runNodeTest('tools/test_offer_equivalence.mjs'),
  () => runNodeTest('tools/test_category_identity.mjs'),
  () => runNodeTest('tools/test_category_images.mjs'),
  // [clean_category_photos.py --check]
  () => {
    console.log('Running: python tools/clean_category_photos.py --check');
    try {
      execSync('python tools/clean_category_photos.py --check', { cwd: projectDir, encoding: 'utf8' });
      console.log('  PASS');
    } catch (e) {
      console.log('  FAIL:', e.status !== undefined ? `exit code ${e.status}` : e.message);
      process.exit(1);
    }
  },
  // [desktop layout]
  () => runNodeTest('tools/test_desktop_layout.mjs'),
  // [language sweep]
  () => runNodeTest('tools/test_language_sweep.mjs'),
  // [system polish]
  () => runNodeTest('tools/test_system_polish.mjs'),
  // [build category illustrations] --check
  () => {
    console.log('Running: node tools/build_category_illustrations.mjs --check');
    try {
      execSync('node tools/build_category_illustrations.mjs --check', { cwd: projectDir, encoding: 'utf8' });
      console.log('  PASS');
    } catch (e) {
      console.log('  FAIL:', e.status !== undefined ? `exit code ${e.status}` : e.message);
      process.exit(1);
    }
  },
  // [taxonomy lazy split]
  () => runNodeTest('tools/test_taxonomy_lazy_split.mjs'),
  // [taxonomy quality report] --check
  () => {
    console.log('Running: node tools/taxonomy_quality_report.mjs --check');
    try {
      execSync('node tools/taxonomy_quality_report.mjs --check', { cwd: projectDir, encoding: 'utf8' });
      console.log('  PASS');
    } catch (e) {
      console.log('  FAIL:', e.status !== undefined ? `exit code ${e.status}` : e.message);
      process.exit(1);
    }
  },
  // [service pricing model]
  () => runNodeTest('tools/test_service_pricing_model.mjs'),
  // [pesapal guards]
  () => runNodeTest('tools/test_pesapal_guards.mjs'),
  // [payment failclosed contract]
  () => runNodeTest('tools/test_payment_failclosed_contract.mjs'),
  // [users privacy inventory]
  () => runNodeTest('tools/test_users_privacy_inventory.mjs'),
  // [app check]
  () => runNodeTest('tools/test_app_check.mjs'),
  // [group orders gate]
  () => runNodeTest('tools/test_group_orders_gate.mjs'),
  // [product foundation contract]
  () => runNodeTest('tools/test_product_foundation_contract.mjs'),
  // [global white system contract]
  () => runNodeTest('tools/test_global_white_system_contract.mjs'),
  // [white system modules contract]
  () => runNodeTest('tools/test_white_system_modules_contract.mjs'),
  // [white system checkpoint2 contract]
  () => runNodeTest('tools/test_white_system_checkpoint2_contract.mjs'),
  // [white system forms contract]
  () => runNodeTest('tools/test_white_system_forms_contract.mjs'),
  // [white system final contract]
  () => runNodeTest('tools/test_white_system_final_contract.mjs'),
  // [buyer dashboard contract]
  () => runNodeTest('tools/test_buyer_dashboard_contract.mjs'),
  // [advertiser billing coming soon contract]
  () => runNodeTest('tools/test_advertiser_billing_coming_soon_contract.mjs'),
  // [ads studio transport link]
  () => runNodeTest('tools/test_ads_studio_transport_link.mjs'),
  // [home ads product cards contract]
  () => runNodeTest('tools/test_home_ads_product_cards_contract.mjs'),
  // [market ranking] && [market visual contract]
  () => {
    runNodeTest('tools/test_market_ranking.mjs');
    runNodeTest('tools/test_market_visual_contract.mjs');
  },
  // [chat home identity contract]
  () => runNodeTest('tools/test_chat_home_identity_contract.mjs'),
  // [nego form]
  () => runNodeTest('tools/test_nego_form.mjs'),
  // [negotiation engine]
  () => runNodeTest('tools/test_negotiation_engine.mjs'),
  // [showcase]
  () => runNodeTest('tools/test_showcase.mjs'),
  // [negotiation dom]
  () => runNodeTest('tools/test_negotiation_dom.mjs'),
  // [chat header sides]
  () => runNodeTest('tools/test_chat_header_sides.mjs'),
  // [chat metadata listener error]
  () => runNodeTest('tools/test_chat_metadata_listener_error.mjs'),
  // [commerce flow]
  () => runNodeTest('tools/test_commerce_flow.mjs'),
  // [delivery nego flow]
  () => runNodeTest('tools/test_delivery_nego_flow.mjs'),
  // [route matcher]
  () => runNodeTest('tools/test_route_matcher.mjs'),
  // [routing]
  () => runNodeTest('tools/test_routing.mjs'),
  // [token inbox]
  () => runNodeTest('tools/test_token_inbox.mjs'),
  // [logistics market]
  () => runNodeTest('tools/test_logistics_market.mjs'),
  // [delivery choice]
  () => runNodeTest('tools/test_delivery_choice.mjs'),
  // [commerce cards]
  () => runNodeTest('tools/test_commerce_cards.mjs'),
  // [product card visual]
  () => runNodeTest('tools/test_product_card_visual.mjs'),
  // [functions resilience]
  () => runNodeTest('tools/test_functions_resilience.mjs'),
  // [chat commerce cards]
  () => runNodeTest('tools/test_chat_commerce_cards.mjs'),
  // [chat e2e journey]
  () => runNodeTest('tools/test_chat_e2e_journey.mjs'),
  // [chat authority contract]
  () => runNodeTest('tools/test_chat_authority_contract.mjs'),
  // [verify nav chain]
  () => runNodeTest('tools/verify_nav_chain.mjs'),
  // [creative system]
  () => runNodeTest('tools/test_creative_system.mjs'),
  // [creator studio upgrade]
  () => runNodeTest('tools/test_creator_studio_upgrade.mjs'),
  // [noncanvas ad designer]
  () => runNodeTest('tools/test_noncanvas_ad_designer.mjs'),
  // [ads governance]
  () => runNodeTest('tools/test_ads_governance.mjs'),
  // [ads delivery engine]
  () => runNodeTest('tools/test_ads_delivery_engine.mjs'),
  // [ads local delivery regression]
  () => runNodeTest('tools/test_ads_local_delivery_regression.mjs'),
  // [unified ad designer]
  () => runNodeTest('tools/test_unified_ad_designer.mjs'),
  // [repair pricing]
  () => runNodeTest('tools/test_repair_pricing.mjs'),
  // [POS contract]
  () => runNodeTest('tools/test_pos_contract.mjs'),
  // [POS level core]
  () => runNodeTest('tools/test_pos_level_core.mjs'),
  // [POS sale lifecycle]
  () => runNodeTest('tools/test_pos_sale_lifecycle.mjs'),
  // [POS return contract]
  () => runNodeTest('tools/test_pos_return_contract.mjs'),
  // [POS return authority]
  () => runNodeTest('tools/test_pos_return_authority.mjs'),
  // [POS void reversal]
  () => runNodeTest('tools/test_pos_void_reversal.mjs'),
  // [POS money reversal]
  () => runNodeTest('tools/test_pos_money_reversal.mjs'),
  // [POS receipt reconciliation]
  () => runNodeTest('tools/test_pos_receipt_reconciliation.mjs'),
  // [POS reports accounting]
  () => runNodeTest('tools/test_pos_reports_accounting.mjs'),
  // [POS offline contract]
  () => runNodeTest('tools/test_pos_offline_contract.mjs'),
  // [POS 4g UI contract]
  () => runNodeTest('tools/test_pos_4g_ui_contract.mjs'),
  // [POS variant unit integration]
  () => runNodeTest('tools/test_pos_product_variant_unit_integration.mjs'),
  // [POS variant lifecycle integration]
  () => runNodeTest('tools/test_pos_variant_lifecycle_integration.mjs'),
  // [POS variant product editor]
  () => runNodeTest('tools/test_pos_variant_product_editor.mjs'),
  // [POS variant return UI]
  () => runNodeTest('tools/test_pos_variant_return_ui.mjs'),
  // [product upload data contract]
  () => runNodeTest('tools/test_product_upload_data_contract.mjs'),
  // [product upload edit roundtrip]
  () => runNodeTest('tools/test_product_upload_edit_roundtrip.mjs'),
  // [product upload image edit contract]
  () => runNodeTest('tools/test_product_upload_image_edit_contract.mjs'),
  // [product upload legacy compatibility]
  () => runNodeTest('tools/test_product_upload_legacy_compatibility.mjs'),
  // [product upload runtime flow]
  () => runNodeTest('tools/test_product_upload_runtime_flow.mjs'),
  // [product builder UI contract]
  () => runNodeTest('tools/test_product_builder_ui_contract.mjs'),
  // [product taxonomy bridge]
  () => runNodeTest('tools/test_product_taxonomy_bridge.mjs'),
  // [product taxonomy integration]
  () => runNodeTest('tools/test_product_taxonomy_integration.mjs'),
  // [final product taxonomy verification]
  () => runNodeTest('tools/test_final_product_taxonomy_verification.mjs'),
  // [variant unit foundation]
  () => runNodeTest('tools/test_variant_unit_foundation.mjs'),
  // [step3a0 authority]
  () => runNodeTest('tools/test_step3a0_authority.mjs'),
  // [step3a1 business store authority]
  () => runNodeTest('tools/test_step3a1_business_store_authority.mjs'),
  // [step3a2 product inventory authority]
  () => runNodeTest('tools/test_step3a2_product_inventory_authority.mjs'),
  // [local functions server]
  () => runNodeTest('tools/test_local_functions_server.mjs'),
  // [studio media design]
  () => runNodeTest('tools/test_studio_media_design.mjs'),
  // [admin control center]
  () => runNodeTest('tools/test_admin_control_center.mjs'),
  // [chat discover design]
  () => runNodeTest('tools/test_chat_discover_design.mjs'),
  // [group chat design]
  () => runNodeTest('tools/test_group_chat_design.mjs'),
  // [r14 contract]
  () => runNodeTest('tools/test_r14_contract.mjs'),
  // [static quality]
  () => runNodeTest('tools/test_static_quality.mjs'),
  // [product name fallback]
  () => runNodeTest('tools/test_product_name_fallback.mjs'),
  // [g1 phase1 write conformance]
  () => runNodeTest('tools/g1/test_phase1_write_conformance.mjs'),
  // [group business design]
  () => runNodeTest('tools/test_group_business_design.mjs'),
  // [netlify headers]
  () => runNodeTest('tools/test_netlify_headers.mjs'),
  // [search tokens]
  () => runNodeTest('tools/test_search_tokens.mjs'),
  // [upload fallback]
  () => runNodeTest('tools/test_upload_fallback.mjs'),
  // [client security part 2]
  () => runNodeTest('tools/test_client_security_part2.mjs'),
  // [wallet escrow verification]
  () => runNodeTest('tools/test_wallet_escrow_verification.mjs'),
  // [marketplace stock truth]
  () => runNodeTest('tools/test_marketplace_stock_truth.mjs'),
  // [services contract part4]
  () => runNodeTest('tools/test_services_contract_part4.mjs'),
  // [service editing part4b]
  () => runNodeTest('tools/test_service_editing_part4b.mjs'),
  // [m2 price display]
  () => runNodeTest('tools/test_m2_price_display.mjs'),
  // [firebase env]
  () => runNodeTest('tools/test_firebase_env.mjs'),
  // [deploy preflight]
  () => runNodeTest('tools/test_deploy_preflight.mjs'),
  // [firebase json deploy]
  () => runNodeTest('tools/test_firebase_json_deploy.mjs'),
  // [store robustness]
  () => runNodeTest('tools/test_store_robustness.mjs'),
  // [store ownership]
  () => runNodeTest('tools/test_store_ownership.mjs'),
  // [canonical domain]
  () => runNodeTest('tools/test_canonical_domain.mjs'),
  // [callable names]
  () => runNodeTest('tools/test_callable_names.mjs'),
  // [category scenes]
  () => runNodeTest('tools/test_category_scenes.mjs'),
  // [legal pages]
  () => runNodeTest('tools/test_legal_pages.mjs'),
  // [search engine]
  () => runNodeTest('tools/test_search_engine.mjs'),
  // [location core]
  () => runNodeTest('tools/test_location_core.mjs'),
  // [UI text]
  () => runNodeTest('tools/test_ui_text.mjs'),
  // [public text privacy]
  () => runNodeTest('tools/test_public_text_privacy.mjs'),
  // [build taxonomy i18n] --check
  () => {
    console.log('Running: node tools/build_taxonomy_i18n.mjs --check');
    try {
      execSync('node tools/build_taxonomy_i18n.mjs --check', { cwd: projectDir, encoding: 'utf8' });
      console.log('  PASS');
    } catch (e) {
      console.log('  FAIL:', e.status !== undefined ? `exit code ${e.status}` : e.message);
      process.exit(1);
    }
  },
  // [firefise rules size]
  () => runNodeTest('tools/test_firestore_rules_size.mjs'),
  // [audit XSS CSP]
  () => runNodeTest('tools/audit_xss_csp.mjs'),
  // [android download banner]
  () => runNodeTest('tools/test_android_download_banner.mjs'),
  // [call signaling two-party]
  () => runNodeTest('tools/test_call_signaling_twoparty.mjs'),
  // [chat hub sokopay mobile fix]
  () => runNodeTest('tools/test_chat_hub_sokopay_mobile_fix.mjs'),
  // [chat hub scroll]
  () => runNodeTest('tools/test_chat_hub_scroll.mjs'),
  // [android webview push route]
  () => runNodeTest('tools/test_android_webview_push_route.mjs'),
  // [push chat routing]
  () => runNodeTest('tools/test_push_chat_routing.mjs'),
  // [a11y contract]
  () => runNodeTest('tools/test_a11y_contract.mjs'),
  // [auth sessions]
  () => runNodeTest('tools/test_auth_sessions.mjs'),
  // [auth sessions rules emulator]
  () => runNodeTest('tools/test_auth_sessions_rules_emulator.mjs'),
  // [nonpayment order hold]
  () => runNodeTest('tools/test_nonpayment_order_hold.mjs'),
  // [search load]
  () => runNodeTest('tools/test_search_load.mjs'),
];

function runNodeTest(testFile) {
  const fullPath = resolve(projectDir, testFile);
  console.log(`Running: node ${testFile}`);
  try {
    execSync(`node "${fullPath}"`, { cwd: projectDir, encoding: 'utf8', stdio: 'inherit' });
    console.log('  PASS');
  } catch (e) {
    console.log('  FAIL (exit code ' + (e.status || 'unknown') + ')');
    // Re-throw to stop the inventory
    throw e;
  }
}

// Execute the full inventory
console.log('=== SokoHai Windows Test Runner ===');
console.log(`Project: ${projectDir}`);
console.log('Executing full test inventory...\n');

let passed = 0;
let failed = 0;

try {
  for (const test of testInventory) {
    try {
      test();
      passed++;
    } catch (e) {
      failed++;
      console.log(`\nÃƒÆ’Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒâ€¦Ã¢â‚¬â„¢ STOPPED at test: ${test.toString().split('(')[0]}`);
      console.log('   This is the first failure. Stopping inventory as per requirements.');
      console.log('   To continue from this point, remove this test from the inventory or fix the issue.');
      break;
    }
  }
} catch (e) {
  // First failure stopped the loop
}

// Summary
console.log('\n=== Test Inventory Complete ===');
console.log(`Total: ${testInventory.length}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log(`Success: ${failed === 0 ? 'YES ÃƒÆ’Ã‚Â¢Ãƒâ€¦Ã¢â‚¬Å“ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œ' : 'NO ÃƒÆ’Ã‚Â¢Ãƒâ€¦Ã¢â‚¬Å“ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â'}`);

process.exit(failed > 0 ? 1 : 0);
