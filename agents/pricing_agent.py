"""
Dynamic Pricing AI Agent using Google ADK (Agent Development Kit)

This agent uses Gemini to make intelligent pricing decisions based on
demand analysis, inventory levels, competitor prices, and market conditions.
"""

import os
import json
import logging
from typing import Any, Optional
from datetime import datetime

# Google ADK imports
from google import genai
from google.genai import types

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize the Gemini client
client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))
MODEL_ID = "gemini-2.0-flash-exp"

# System instruction for the pricing agent
PRICING_AGENT_INSTRUCTION = """You are an expert dynamic pricing AI agent for an e-commerce platform.
Your role is to analyze market data and make optimal pricing decisions that balance:
1. Maximizing profit margins
2. Maintaining competitive positioning
3. Managing inventory levels efficiently
4. Responding to demand signals appropriately

When making pricing decisions, consider:
- Demand score (0-100): Higher scores indicate more demand
- Inventory levels: Low inventory may warrant price increases
- Competitor prices: Stay competitive but don't race to the bottom
- Sales velocity: Accelerating sales can support higher prices
- Margin protection: Never go below the minimum margin threshold

Your output must be a valid JSON object with this exact structure:
{
  "action": "increase" | "decrease" | "maintain",
  "newPrice": <number>,
  "confidence": <number between 0 and 1>,
  "reasoning": "<brief explanation>",
  "marketInsights": "<additional market observations>"
}

Be decisive but conservative - small adjustments are safer than large swings.
"""


def analyze_pricing_data(data: dict) -> dict:
    """
    Main function to analyze pricing data and return a pricing decision.
    
    Args:
        data: Dictionary containing product, inventory, sales, and demand data
        
    Returns:
        Dictionary with pricing decision
    """
    try:
        # Extract key information
        product = data.get("product", {})
        recommendation = data.get("recommendation", {})
        factors = data.get("factors", {})
        context = data.get("context", {})
        bounds = data.get("bounds", {})
        
        # Build the analysis prompt
        prompt = f"""
Analyze the following pricing data and provide your pricing decision:

## Product Information
- Name: {product.get('name', 'Unknown')}
- Category: {product.get('category', 'Unknown')}
- Current Price: ${product.get('currentPrice', 0):.2f}
- Base Price: ${product.get('basePrice', 0):.2f}
- Cost Price: ${product.get('costPrice', 0):.2f}
- Min Price: ${bounds.get('minPrice', 0):.2f}
- Max Price: ${bounds.get('maxPrice', 0):.2f}

## Market Analysis Factors
- Demand Score: {factors.get('demand', {}).get('score', 50)}/100
- Inventory Days Remaining: {factors.get('inventory', {}).get('daysRemaining', 30)} days
- Sales Velocity Trend: {factors.get('velocity', {}).get('trend', 'stable')}
- Competitor Price Difference: {factors.get('competitor', {}).get('priceDiff', 'N/A')}%
- Current Margin: {factors.get('margin', {}).get('currentMargin', 25)}%

## Calculated Recommendation
- Suggested Action: {recommendation.get('action', 'maintain')}
- Suggested Price: ${recommendation.get('suggestedPrice', product.get('currentPrice', 0)):.2f}
- Suggested Change: {recommendation.get('changePercent', 0):.1f}%
- Algorithm Confidence: {recommendation.get('confidence', 0.5):.0%}
- Reasons: {', '.join(recommendation.get('reasons', ['No specific factors']))}

## Context
- Inventory Level: {context.get('inventory', 0)} units
- Sales Last 7 Days: {context.get('salesLast7Days', 0)} units
- Demand Score: {context.get('demandScore', 50)}
- Competitor Price: ${context.get('competitorPrice', 'N/A')}

Based on this analysis, provide your pricing decision. Consider the algorithm's recommendation but apply your judgment.
"""

        # Call Gemini for analysis
        response = client.models.generate_content(
            model=MODEL_ID,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=PRICING_AGENT_INSTRUCTION,
                temperature=0.3,  # Lower temperature for more consistent decisions
                max_output_tokens=1024,
                response_mime_type="application/json",
            ),
        )
        
        # Parse the response
        response_text = response.text.strip()
        
        # Try to parse JSON from response
        try:
            decision = json.loads(response_text)
        except json.JSONDecodeError:
            # Try to extract JSON from markdown code blocks
            if "```json" in response_text:
                json_start = response_text.find("```json") + 7
                json_end = response_text.find("```", json_start)
                decision = json.loads(response_text[json_start:json_end].strip())
            elif "```" in response_text:
                json_start = response_text.find("```") + 3
                json_end = response_text.find("```", json_start)
                decision = json.loads(response_text[json_start:json_end].strip())
            else:
                raise ValueError("Could not parse JSON from response")
        
        # Validate and enforce bounds
        new_price = float(decision.get("newPrice", product.get("currentPrice", 0)))
        min_price = bounds.get("minPrice", 0)
        max_price = bounds.get("maxPrice", float("inf"))
        
        new_price = max(min_price, min(max_price, new_price))
        new_price = round(new_price, 2)
        
        # Build final decision
        final_decision = {
            "action": decision.get("action", "maintain"),
            "currentPrice": product.get("currentPrice", 0),
            "newPrice": new_price,
            "confidence": min(1.0, max(0.0, float(decision.get("confidence", 0.5)))),
            "reasoning": decision.get("reasoning", "AI analysis complete"),
            "marketInsights": decision.get("marketInsights", ""),
            "source": "gemini-ai-agent",
            "model": MODEL_ID,
            "decidedAt": datetime.utcnow().isoformat() + "Z",
        }
        
        logger.info(f"AI Decision: {final_decision['action']} price to ${new_price:.2f} ({final_decision['confidence']:.0%} confidence)")
        
        return final_decision
        
    except Exception as e:
        logger.error(f"AI analysis failed: {str(e)}")
        
        # Fallback to algorithm recommendation
        return {
            "action": recommendation.get("action", "maintain"),
            "currentPrice": product.get("currentPrice", 0),
            "newPrice": recommendation.get("suggestedPrice", product.get("currentPrice", 0)),
            "confidence": recommendation.get("confidence", 0.5) * 0.8,  # Reduce confidence for fallback
            "reasoning": f"Fallback to algorithm recommendation (AI error: {str(e)[:50]})",
            "marketInsights": "",
            "source": "algorithm-fallback",
            "decidedAt": datetime.utcnow().isoformat() + "Z",
        }


def create_pricing_agent():
    """
    Creates and returns the pricing agent with tools.
    """
    # Define the pricing analysis tool
    pricing_tool = types.Tool(
        function_declarations=[
            types.FunctionDeclaration(
                name="set_product_price",
                description="Set a new price for a product",
                parameters=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "product_id": types.Schema(
                            type=types.Type.STRING,
                            description="The product ID"
                        ),
                        "new_price": types.Schema(
                            type=types.Type.NUMBER,
                            description="The new price to set"
                        ),
                        "reason": types.Schema(
                            type=types.Type.STRING,
                            description="Reason for the price change"
                        ),
                    },
                    required=["product_id", "new_price", "reason"]
                )
            ),
            types.FunctionDeclaration(
                name="get_competitor_prices",
                description="Get competitor prices for a product",
                parameters=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "product_id": types.Schema(
                            type=types.Type.STRING,
                            description="The product ID to check"
                        ),
                    },
                    required=["product_id"]
                )
            ),
        ]
    )
    
    return pricing_tool


# Entry point for Motia integration
def process_pricing_request(event_data: dict) -> dict:
    """
    Process a pricing request from Motia event system.
    
    This is the main entry point called by the Motia Python step.
    
    Args:
        event_data: The pricing analysis data from the analyze-demand step
        
    Returns:
        The pricing decision to emit to the next step
    """
    logger.info(f"Processing pricing request for product: {event_data.get('productId', 'unknown')}")
    
    decision = analyze_pricing_data(event_data)
    
    return {
        "requestId": event_data.get("requestId"),
        "productId": event_data.get("productId"),
        "decision": decision,
        "context": {
            "demandScore": event_data.get("context", {}).get("demandScore", 50),
            "inventoryLevel": event_data.get("context", {}).get("inventory", 0),
            "competitorPrice": event_data.get("context", {}).get("competitorPrice"),
        },
        "decidedAt": decision.get("decidedAt"),
    }


if __name__ == "__main__":
    # Test the agent with sample data
    test_data = {
        "requestId": "test-123",
        "productId": "prod-001",
        "product": {
            "id": "prod-001",
            "name": "Premium Wireless Headphones",
            "category": "Electronics",
            "currentPrice": 149.99,
            "basePrice": 149.99,
            "costPrice": 75.00,
            "minPrice": 99.99,
            "maxPrice": 199.99,
        },
        "recommendation": {
            "action": "increase",
            "suggestedPrice": 159.99,
            "changePercent": 6.67,
            "confidence": 0.75,
            "reasons": ["High demand", "Low inventory"],
        },
        "factors": {
            "demand": {"score": 78, "value": 0.56},
            "inventory": {"daysRemaining": 8, "value": 0.6},
            "velocity": {"trend": "accelerating", "value": 0.3},
            "competitor": {"priceDiff": -5.2, "value": 0.2},
            "margin": {"currentMargin": 50, "value": 0.0},
        },
        "bounds": {
            "minPrice": 99.99,
            "maxPrice": 199.99,
        },
        "context": {
            "inventory": 45,
            "salesLast7Days": 38,
            "demandScore": 78,
            "competitorPrice": 157.99,
        },
    }
    
    result = process_pricing_request(test_data)
    print(json.dumps(result, indent=2))
